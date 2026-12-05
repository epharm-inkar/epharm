using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;
using FirebirdSql.Data.FirebirdClient;

namespace CustomerDisplay.Services
{
    /// <summary>
    /// Pharmacy stock from the till's own Standard-N base (owner, 05.12.2026). Read-only, the physical table WAREBASE,
    /// only lots with a non-zero quantity (the QUANT index keeps it to a few thousand rows of tens of thousands).
    /// Lots of the fixed-assets and household stores (agents 1277 and 1278) are left out, as the cashier view does.
    /// </summary>
    public sealed partial class StandardNDbLookup
    {
        internal const string StockLotsSql = @"
            select w.WARE_ID, w.BCODE_IZG, w.QUANT from WAREBASE w
             where w.QUANT > 0.0005 and coalesce(w.BASE_AGENT_ID, 0) not in (1277, 1278)
            union all
            select w.WARE_ID, w.BCODE_IZG, w.QUANT from WAREBASE w
             where w.QUANT < -0.0005 and coalesce(w.BASE_AGENT_ID, 0) not in (1277, 1278)";

        /// <summary>Same lots with what a supply says about them, for the diagnostics zip only (research of 05.12.2026).</summary>
        internal const string StockResearchSql = @"
            select w.PART_ID, w.WARE_ID, w.SNAME, w.SIZG, w.BCODE_IZG, w.BARCODE, w.QUANT, w.REALQUANT, w.BLOCK_QUANT,
                   w.PRICE, w.PRICE_Z, w.GODENDO, w.SERIA, w.DEP, w.PART_TYPE, w.BASE_AGENT_ID, w.DOC_ID, w.DOCDATE,
                   w.DOCAGENT, w.INSERTDT, w.UPDATEDT
              from WAREBASE w where w.QUANT > 0.0005 or w.QUANT < -0.0005";

        private const int StockTimeoutSec = 10;
        private const int MaxStockLots = 200_000;

        /// <summary>Throws when the base cannot be read; the caller keeps showing offers unchecked.</summary>
        public IReadOnlyList<StockLot> ReadStockLots()
        {
            if (!_cfg.StandardNDbEnabled) throw new InvalidOperationException("чтение базы Стандарт-Н выключено");
            using var conn = OpenConnection();
            using var transaction = conn.BeginTransaction(new FbTransactionOptions
            { TransactionBehavior = FbTransactionBehavior.Read | FbTransactionBehavior.ReadCommitted | FbTransactionBehavior.RecVersion | FbTransactionBehavior.NoWait });
            using var cmd = conn.CreateCommand();
            cmd.Transaction = transaction;
            cmd.CommandTimeout = StockTimeoutSec;
            cmd.CommandText = StockLotsSql;
            var lots = new List<StockLot>();
            using (var reader = cmd.ExecuteReader())
            {
                while (reader.Read())
                {
                    if (lots.Count >= MaxStockLots) throw new InvalidOperationException("слишком много партий с остатком");
                    lots.Add(new StockLot(
                        reader.IsDBNull(0) ? null : Convert.ToString(reader.GetValue(0), CultureInfo.InvariantCulture),
                        reader.IsDBNull(1) ? null : Convert.ToString(reader.GetValue(1), CultureInfo.InvariantCulture),
                        reader.IsDBNull(2) ? 0 : Convert.ToDouble(reader.GetValue(2), CultureInfo.InvariantCulture)));
                }
            }
            transaction.Commit();
            return lots;
        }

        /// <summary>
        /// Diagnostics only: the stock lots as CSV and the WAREBASE schema of this pharmacy's Standard-N release.
        /// Nothing personal is in it. Never throws: an error becomes the text of the file.
        /// </summary>
        public string StockResearchCsv()
        {
            var csv = new StringBuilder();
            try
            {
                using var conn = OpenConnection();
                using var transaction = conn.BeginTransaction(new FbTransactionOptions
                { TransactionBehavior = FbTransactionBehavior.Read | FbTransactionBehavior.ReadCommitted | FbTransactionBehavior.RecVersion | FbTransactionBehavior.NoWait });
                using var cmd = conn.CreateCommand();
                cmd.Transaction = transaction;
                cmd.CommandTimeout = 30;
                cmd.CommandText = StockResearchSql;
                using var reader = cmd.ExecuteReader();
                for (var i = 0; i < reader.FieldCount; i++) csv.Append(i == 0 ? "" : ";").Append(reader.GetName(i));
                csv.AppendLine();
                var rows = 0;
                while (reader.Read() && rows++ < MaxStockLots)
                {
                    for (var i = 0; i < reader.FieldCount; i++)
                    {
                        if (i > 0) csv.Append(';');
                        if (reader.IsDBNull(i)) continue;
                        var value = reader.GetValue(i);
                        var text = value is DateTime time
                            ? time.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture)
                            : Convert.ToString(value, CultureInfo.InvariantCulture) ?? "";
                        csv.Append(text.Replace(';', ',').Replace('\r', ' ').Replace('\n', ' ').Trim());
                    }
                    csv.AppendLine();
                }
            }
            catch (Exception error)
            {
                csv.AppendLine("ОШИБКА: " + error.GetBaseException().Message);
            }
            return csv.ToString();
        }

        /// <summary>Diagnostics only: columns and indexes of the stock tables, to confirm the release's schema.</summary>
        public string StockSchemaText()
        {
            var text = new StringBuilder();
            try
            {
                using var conn = OpenConnection();
                using var cmd = conn.CreateCommand();
                cmd.CommandTimeout = 10;
                cmd.CommandText = @"
                    select trim(i.RDB$RELATION_NAME), trim(i.RDB$INDEX_NAME), trim(s.RDB$FIELD_NAME), coalesce(i.RDB$INDEX_INACTIVE, 0)
                      from RDB$INDICES i join RDB$INDEX_SEGMENTS s on s.RDB$INDEX_NAME = i.RDB$INDEX_NAME
                     where i.RDB$RELATION_NAME in ('WAREBASE', 'PARTS') order by 1, 2, s.RDB$FIELD_POSITION";
                using (var reader = cmd.ExecuteReader())
                    while (reader.Read())
                        text.AppendLine($"index {reader.GetString(0)} {reader.GetString(1)} {reader.GetString(2)}{(Convert.ToInt32(reader.GetValue(3)) == 1 ? " (выключен)" : "")}");
                cmd.CommandText = @"
                    select trim(RDB$RELATION_NAME), trim(RDB$FIELD_NAME) from RDB$RELATION_FIELDS
                     where RDB$RELATION_NAME in ('WAREBASE', 'PARTS') order by 1, RDB$FIELD_POSITION";
                using (var reader = cmd.ExecuteReader())
                    while (reader.Read())
                        text.AppendLine($"column {reader.GetString(0)} {reader.GetString(1)}");
            }
            catch (Exception error)
            {
                text.AppendLine("ОШИБКА: " + error.GetBaseException().Message);
            }
            return text.ToString();
        }
    }
}
