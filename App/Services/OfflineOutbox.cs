using System;
using System.Collections.Generic;
using System.IO;
using System.Text.Json;
using CustomerDisplay.Models.Posm;
using Microsoft.Data.Sqlite;

namespace CustomerDisplay.Services
{
    /// <summary>Запись очереди исходящих (sale / outcome).</summary>
    public sealed class OutboxItem
    {
        public string Id { get; set; } = "";
        public string Kind { get; set; } = "";       // "sale" | "fiscal-sale" | "outcome" | "shown"
        public string Payload { get; set; } = "";     // JSON
        public int Attempts { get; set; }
    }

    /// <summary>
    /// Локальная SQLite-очередь гарантированной доставки на кассе (касса с нестабильным интернетом).
    /// Любое исходящее сначала пишется сюда, фоновый OutboxFlusher досылает с backoff. Идемпотентность —
    /// каждое исходящее имеет устойчивый id; для sale он детерминирован по аптеке и DOCS.ID.
    /// Файл: C:\Epharm\outbox.db.
    /// </summary>
    public sealed class OfflineOutbox
    {
        private readonly string _connString;
        private readonly object _lock = new();

        public OfflineOutbox(string dbPath)
        {
            var dir = Path.GetDirectoryName(dbPath);
            if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
            _connString = new SqliteConnectionStringBuilder { DataSource = dbPath }.ToString();
            Init();
        }

        private void Init()
        {
            using var conn = Open();
            // WAL + synchronous=NORMAL — устойчивость к внезапному обесточиванию/крашу кассы
            // (форс-мажор): незавершённая транзакция откатывается, БД не бьётся, очередь переживает
            // power-loss. WAL также не блокирует чтение во время записи.
            using (var pragma = conn.CreateCommand())
            {
                pragma.CommandText = "PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;";
                pragma.ExecuteNonQuery();
            }
            using var cmd = conn.CreateCommand();
            cmd.CommandText = @"
                CREATE TABLE IF NOT EXISTS outbox (
                    id            TEXT PRIMARY KEY,
                    kind          TEXT NOT NULL,
                    payload       TEXT NOT NULL,
                    created_at    TEXT NOT NULL,
                    attempts      INTEGER NOT NULL DEFAULT 0,
                    next_retry_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS outbox_rejected (
                    id TEXT PRIMARY KEY,
                    kind TEXT NOT NULL,
                    payload TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    attempts INTEGER NOT NULL,
                    rejections INTEGER NOT NULL,
                    archived_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS outbox_legacy_sale_evidence (
                    id TEXT PRIMARY KEY,
                    kind TEXT NOT NULL,
                    payload TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    attempts INTEGER NOT NULL,
                    next_retry_at TEXT NOT NULL,
                    archived_at TEXT NOT NULL
                );";
            cmd.ExecuteNonQuery();
            EnsureRejectionsColumn(conn);
        }

        // Queues written by earlier POSM builds have no rejection counter.
        private static void EnsureRejectionsColumn(SqliteConnection conn)
        {
            using var columns = conn.CreateCommand();
            columns.CommandText = "SELECT COUNT(*) FROM pragma_table_info('outbox') WHERE name = 'rejections';";
            if (Convert.ToInt64(columns.ExecuteScalar()) > 0) return;
            using var alter = conn.CreateCommand();
            alter.CommandText = "ALTER TABLE outbox ADD COLUMN rejections INTEGER NOT NULL DEFAULT 0;";
            alter.ExecuteNonQuery();
        }

        /// <summary>A record the backend refused for good is retried at most this often...</summary>
        public static readonly TimeSpan RejectedRetryInterval = TimeSpan.FromHours(1);

        /// <summary>...and after this many refusals it moves to <c>outbox_rejected</c> (kept, never sent again).</summary>
        public const int MaxRejections = 5;

        public void Enqueue(string id, string kind, string payloadJson)
        {
            lock (_lock)
            {
                using var conn = Open();
                using var transaction = conn.BeginTransaction();
                // A record the backend already refused for good stays archived: recovery at every start
                // used to put it back and resend the whole refused batch for five more hours (INK-612).
                using (var archived = conn.CreateCommand())
                {
                    archived.Transaction = transaction;
                    archived.CommandText = "SELECT COUNT(*) FROM outbox_rejected WHERE id = $id;";
                    archived.Parameters.AddWithValue("$id", id);
                    if (Convert.ToInt64(archived.ExecuteScalar()) > 0)
                    {
                        transaction.Commit();
                        return;
                    }
                }
                using var cmd = conn.CreateCommand();
                cmd.Transaction = transaction;
                cmd.CommandText = @"INSERT OR IGNORE INTO outbox (id, kind, payload, created_at, attempts, next_retry_at)
                                    VALUES ($id, $kind, $payload, $now, 0, $now);";
                var now = DateTimeOffset.UtcNow.ToString("o");
                cmd.Parameters.AddWithValue("$id", id);
                cmd.Parameters.AddWithValue("$kind", kind);
                cmd.Parameters.AddWithValue("$payload", payloadJson);
                cmd.Parameters.AddWithValue("$now", now);
                if (cmd.ExecuteNonQuery() == 0 && kind == "sale")
                    UpgradeConfirmedLegacySale(conn, transaction, id, payloadJson, now);
                transaction.Commit();
            }
        }

        private static void UpgradeConfirmedLegacySale(
            SqliteConnection conn, SqliteTransaction transaction, string id, string payloadJson, string now)
        {
            SaleReport? confirmed;
            try { confirmed = JsonSerializer.Deserialize<SaleReport>(payloadJson, EpharmJson.Options); }
            catch (JsonException) { return; } // An invalid duplicate can never replace preserved evidence.
            if (confirmed == null || !ReceiptFinalizationRules.IsConfirmedPrint(confirmed.CaptureSource)) return;

            using var read = conn.CreateCommand();
            read.Transaction = transaction;
            read.CommandText = "SELECT payload FROM outbox WHERE id=$id AND kind='sale';";
            read.Parameters.AddWithValue("$id", id);
            if (read.ExecuteScalar() is not string original) return;
            SaleReport? preserved;
            try { preserved = JsonSerializer.Deserialize<SaleReport>(original, EpharmJson.Options); }
            catch (JsonException) { return; }
            if (preserved == null || !ReceiptFinalizationRules.IsKnownUnconfirmedLegacySource(preserved.CaptureSource)) return;
            if (!string.Equals(id, confirmed.SaleId, StringComparison.Ordinal) ||
                !ReceiptFinalizationRules.IsSamePhysicalSaleConfirmedAfterLegacyFailure(preserved, confirmed))
                throw new InvalidDataException("Confirmed sale does not match preserved physical receipt identity.");

            // The old queue row remains recoverable in full. Any conflicting archive aborts
            // this transaction; neither evidence nor the canonical row is silently replaced.
            using var archive = conn.CreateCommand();
            archive.Transaction = transaction;
            archive.CommandText = @"INSERT INTO outbox_legacy_sale_evidence
                (id,kind,payload,created_at,attempts,next_retry_at,archived_at)
                SELECT id,kind,payload,created_at,attempts,next_retry_at,$now FROM outbox WHERE id=$id;";
            archive.Parameters.AddWithValue("$id", id);
            archive.Parameters.AddWithValue("$now", now);
            archive.ExecuteNonQuery();
            using var update = conn.CreateCommand();
            update.Transaction = transaction;
            update.CommandText = @"UPDATE outbox SET payload=$payload,attempts=0,rejections=0,next_retry_at=$now
                                   WHERE id=$id AND kind='sale';";
            update.Parameters.AddWithValue("$id", id);
            update.Parameters.AddWithValue("$payload", payloadJson);
            update.Parameters.AddWithValue("$now", now);
            update.ExecuteNonQuery();
        }

        /// <summary>
        /// Готовые записи, старые первыми. Известные неподтверждённые legacy sale сохраняются,
        /// но исключаются ДО LIMIT: они не должны отправляться или задерживать остальную очередь.
        /// Unsupported event kinds are also preserved before LIMIT for rollback compatibility.
        /// </summary>
        public IReadOnlyList<OutboxItem> DequeueReady(int limit = 20)
        {
            lock (_lock)
            {
                var result = new List<OutboxItem>();
                using var conn = Open();
                using var cmd = conn.CreateCommand();
                cmd.CommandText = @"SELECT id, kind, payload, attempts FROM outbox
                    WHERE next_retry_at <= $now
                      AND kind IN ('sale', 'fiscal-sale', 'outcome', 'shown')
                      AND NOT (kind = 'sale' AND EXISTS (
                        SELECT 1 FROM json_each(CASE WHEN json_valid(payload) THEN payload ELSE '{}' END)
                        WHERE key COLLATE NOCASE = 'captureSource' AND type = 'text'
                          AND value IN ($documentSwitch, $disappearance)
                      ))
                    ORDER BY created_at LIMIT $limit;";
                cmd.Parameters.AddWithValue("$now", DateTimeOffset.UtcNow.ToString("o"));
                cmd.Parameters.AddWithValue("$limit", limit);
                cmd.Parameters.AddWithValue("$documentSwitch", ReceiptFinalizationRules.UnconfirmedDocumentSwitchSource);
                cmd.Parameters.AddWithValue("$disappearance", ReceiptFinalizationRules.UnconfirmedDisappearanceSource);
                using var rd = cmd.ExecuteReader();
                while (rd.Read())
                {
                    result.Add(new OutboxItem
                    {
                        Id = rd.GetString(0),
                        Kind = rd.GetString(1),
                        Payload = rd.GetString(2),
                        Attempts = rd.GetInt32(3),
                    });
                }
                return result;
            }
        }

        public void Remove(string id)
        {
            lock (_lock)
            {
                using var conn = Open();
                using var cmd = conn.CreateCommand();
                cmd.CommandText = "DELETE FROM outbox WHERE id = $id;";
                cmd.Parameters.AddWithValue("$id", id);
                cmd.ExecuteNonQuery();
            }
        }

        /// <summary>
        /// Сбросить расписание: все записи становятся «к отправке сейчас» (next_retry_at = now).
        /// Зовётся при ВОЗВРАТЕ сети — причина backoff (нет интернета) исчезла, поэтому копившиеся
        /// в офлайне sale/shown досылаем немедленно, не дожидаясь окна экспоненциального backoff
        /// (которое могло вырасти до 30 минут). attempts не трогаем — если снова не доедет, backoff
        /// продолжится с того же места.
        /// </summary>
        public void MarkAllDue()
        {
            lock (_lock)
            {
                using var conn = Open();
                using var cmd = conn.CreateCommand();
                // A record the backend refused for good keeps its hourly schedule: a network flap is no reason to resend it.
                cmd.CommandText = "UPDATE outbox SET next_retry_at = $now WHERE rejections = 0;";
                cmd.Parameters.AddWithValue("$now", DateTimeOffset.UtcNow.ToString("o"));
                cmd.ExecuteNonQuery();
            }
        }

        /// <summary>Экспоненциальный backoff: 2^attempts минут, максимум 30 минут.</summary>
        public void Reschedule(string id, int attempts)
        {
            lock (_lock)
            {
                var delayMin = Math.Min(30, Math.Pow(2, Math.Min(attempts, 5)));
                var next = DateTimeOffset.UtcNow.AddMinutes(delayMin).ToString("o");
                using var conn = Open();
                using var cmd = conn.CreateCommand();
                cmd.CommandText = "UPDATE outbox SET attempts = attempts + 1, next_retry_at = $next WHERE id = $id;";
                cmd.Parameters.AddWithValue("$next", next);
                cmd.Parameters.AddWithValue("$id", id);
                cmd.ExecuteNonQuery();
            }
        }

        /// <summary>
        /// The backend refused this record for good (see <see cref="SaleDeliveryResult.Rejected"/>).
        /// Retry it in an hour; after <see cref="MaxRejections"/> refusals move it, unchanged, to
        /// <c>outbox_rejected</c> so it stops costing a request every few minutes.
        /// </summary>
        /// <returns>true when the record was moved to the archive.</returns>
        public bool RecordRejection(string id)
        {
            lock (_lock)
            {
                var now = DateTimeOffset.UtcNow;
                using var conn = Open();
                using var transaction = conn.BeginTransaction();
                using var update = conn.CreateCommand();
                update.Transaction = transaction;
                update.CommandText = @"UPDATE outbox SET attempts = attempts + 1, rejections = rejections + 1,
                                       next_retry_at = $next WHERE id = $id;";
                update.Parameters.AddWithValue("$next", now.Add(RejectedRetryInterval).ToString("o"));
                update.Parameters.AddWithValue("$id", id);
                update.ExecuteNonQuery();

                using var archive = conn.CreateCommand();
                archive.Transaction = transaction;
                archive.CommandText = @"INSERT OR REPLACE INTO outbox_rejected
                    (id, kind, payload, created_at, attempts, rejections, archived_at)
                    SELECT id, kind, payload, created_at, attempts, rejections, $now FROM outbox
                    WHERE id = $id AND rejections >= $max;";
                archive.Parameters.AddWithValue("$now", now.ToString("o"));
                archive.Parameters.AddWithValue("$id", id);
                archive.Parameters.AddWithValue("$max", MaxRejections);
                var archived = archive.ExecuteNonQuery() > 0;
                if (archived)
                {
                    using var delete = conn.CreateCommand();
                    delete.Transaction = transaction;
                    delete.CommandText = "DELETE FROM outbox WHERE id = $id;";
                    delete.Parameters.AddWithValue("$id", id);
                    delete.ExecuteNonQuery();
                }
                transaction.Commit();
                return archived;
            }
        }

        private SqliteConnection Open()
        {
            var conn = new SqliteConnection(_connString);
            conn.Open();
            return conn;
        }
    }
}
