using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text.Json;
using System.Text;
using CustomerDisplay.Models.Posm;

namespace CustomerDisplay.Services
{
    public enum FiscalReceiptCaptureStatus
    {
        WaitingForAuthoritativeSource,
        Stored,
        Rejected,
    }

    public sealed class FiscalReceiptCaptureResult
    {
        public FiscalReceiptCaptureStatus Status { get; init; }
        public string? Reason { get; init; }
        public string? StoredPath { get; init; }
    }

    public sealed class StoredFiscalReceiptMetadata
    {
        public int SchemaVersion { get; set; } = 1;
        public string StoredFileName { get; set; } = "";
        public string Sha256 { get; set; } = "";
        public string SourceManifestFileName { get; set; } = "";
        public DateTimeOffset StoredAt { get; set; }
        public FiscalReceiptManifest Manifest { get; set; } = new();
    }

    public sealed class FiscalReceiptRefreshResult
    {
        public int Captured { get; init; }
        public int Waiting { get; init; }
        public int Rejected { get; init; }
        public int Cleaned { get; init; }
    }

    /// <summary>
    /// Stores only an authoritative fiscal PDF/PNG accepted by IFiscalReceiptSource. POSM never
    /// reconstructs a fiscal-looking image from its cart. A local artifact is removed only after
    /// the structured sale was acknowledged and the configured inspection retention elapsed.
    /// </summary>
    public sealed partial class ReceiptArtifactStore
    {
        private const string PayloadFileName = "sale.json";
        private const string MetadataFileName = "fiscal-receipt.json";
        private const string StatusFileName = "fiscal-capture-status.json";
        private const string DeliveryFileName = "sale-delivered.json";
        private const string FiscalDeliveryFileName = "fiscal-metadata-delivered.json";
        private const string FiscalQueuedFileName = "fiscal-metadata-queued.json";
        private const string HandoffCleanedFileName = "fiscal-handoff-cleaned.json";
        private const string PreservedHashesFileName = "preserved-files.sha256.json";

        private readonly string _activeRoot;
        private readonly string _pendingRoot;
        private readonly string _quarantineRoot;
        private readonly string _legacyUnconfirmedRoot;
        private readonly string _observedGroupsRoot;
        private readonly string _receiptRoot;
        private readonly string _unresolvedGroupsRoot;
        private const int MaximumUnresolvedArchives = 4096;
        private const long MaximumUnresolvedArchiveBytes = 64 * 1024 * 1024;
        private const int MaximumUnresolvedEntryBytes = 8 * 1024 * 1024;
        private readonly IFiscalReceiptSource _source;
        private readonly Action<string>? _log;
        private readonly TimeSpan _activeRetention;
        private readonly TimeSpan _completedRetention;
        private readonly Func<DateTimeOffset> _utcNow;
        private readonly object _gate = new();

        public ReceiptArtifactStore(
            string rootPath,
            IFiscalReceiptSource source,
            Action<string>? log = null,
            int activeRetentionDays = 2,
            int completedRetentionHours = 24,
            Func<DateTimeOffset>? utcNow = null)
        {
            if (string.IsNullOrWhiteSpace(rootPath))
                throw new ArgumentException("Receipt capture path is empty.", nameof(rootPath));

            _source = source ?? throw new ArgumentNullException(nameof(source));
            _log = log;
            _activeRetention = TimeSpan.FromDays(Math.Clamp(activeRetentionDays, 1, 30));
            _completedRetention = TimeSpan.FromHours(Math.Clamp(completedRetentionHours, 1, 168));
            _utcNow = utcNow ?? (() => DateTimeOffset.UtcNow);
            _activeRoot = Path.Combine(rootPath, "active");
            _pendingRoot = Path.Combine(rootPath, "pending");
            _quarantineRoot = Path.Combine(rootPath, "quarantine");
            _legacyUnconfirmedRoot = Path.Combine(rootPath, "legacy-unconfirmed");
            _observedGroupsRoot = Path.Combine(rootPath, "observed-groups");
            _receiptRoot = Path.GetFullPath(rootPath);
            _unresolvedGroupsRoot = Path.Combine(_receiptRoot, "unresolved-observed-groups");
            Directory.CreateDirectory(_activeRoot);
            Directory.CreateDirectory(_pendingRoot);
            Directory.CreateDirectory(_quarantineRoot);
        }

        public void SaveDraft(SaleReport sale)
        {
            if (sale == null) throw new ArgumentNullException(nameof(sale));
            lock (_gate)
            {
                var dir = Path.Combine(_activeRoot, SafeId(sale.SaleId));
                Directory.CreateDirectory(dir);
                WriteJsonAtomic(Path.Combine(dir, PayloadFileName), sale);
            }
        }

        public IReadOnlyList<StandardNObservedReceiptGroup> ReadObservedGroups()
        {
            lock (_gate) return ReadObservedGroupsLocked();
        }

        public bool SaveObservedGroup(StandardNObservedReceiptGroup group) => SaveObservedGroups(new[] { group });

        public bool SaveObservedGroups(IReadOnlyList<StandardNObservedReceiptGroup> changes)
        {
            foreach (var group in changes) ValidateObservedGroup(group);
            if (changes.Select(ObservedStorageKey).Distinct().Count() != changes.Count)
                throw new InvalidDataException("Duplicate observed receipt identities.");
            lock (_gate)
            {
                using var mutation = LockObservedMutations();
                var archiveIndex = ReadUnresolvedArchiveIndexLocked();
                var groups = ReadObservedGroupsLocked(archiveIndex: archiveIndex).ToDictionary(ObservedStorageKey, StringComparer.Ordinal);
                foreach (var group in changes)
                {
                    var key = ObservedStorageKey(group);
                    // Never revive an archived receipt, nor start a NEW receipt on an archived checkout session. A receipt
                    // already in the hot journal that only shares the archived checkout keeps being updated (INK-263).
                    var archives = FindUnresolvedArchivesLocked(group, archiveIndex);
                    if (PhysicalArchives(group, archives).Count != 0 || archives.Count != 0 && !groups.ContainsKey(key)) return false;
                    if (groups.TryGetValue(key, out var original)) ValidateObservedTransition(original, group);
                    else if (groups.Count >= 32) return false;
                    groups[key] = group;
                }
                WriteObservedGroupsLocked(groups.Values.ToArray());
                return true;
            }
        }

        /// <summary>
        /// The caller has already preserved the reward journal and twice verified source absence.
        /// Absence is NOT cancellation/payment proof. Preserve that unresolved state permanently
        /// before freeing its hot slot; the physical identity and checkout must never be revived.
        /// </summary>
        public bool ArchiveUnresolvedObservedGroup(StandardNObservedReceiptGroup expected, string confirmationAuditJson)
        {
            ValidateObservedGroup(expected);
            var audit = CanonicalUnresolvedAudit(confirmationAuditJson);
            lock (_gate)
            {
                using var mutation = LockObservedMutations();
                var expectedJson = JsonSerializer.Serialize(expected, EpharmJson.Options);
                // Deserialize a private copy: mutable caller collections cannot change the archived proof.
                expected = JsonSerializer.Deserialize<StandardNObservedReceiptGroup>(expectedJson, EpharmJson.Options)!;
                ValidateUnresolvedCandidate(expected);
                ValidateUnresolvedAudit(expected, audit);
                var groups = ReadObservedGroupsLocked(includeArchived: true);
                var key = ObservedStorageKey(expected);
                var original = groups.SingleOrDefault(group => ObservedStorageKey(group) == key);
                if (original != null && JsonSerializer.Serialize(original, EpharmJson.Options) != expectedJson)
                    throw new InvalidDataException("Observed group changed before unresolved preservation.");
                var previous = FindUnresolvedArchivesLocked(expected, ReadUnresolvedArchiveIndexLocked());
                if (previous.Count > 0)
                {
                    if (previous.Count != 1 || previous[0].OriginalGroupJson != expectedJson)
                        throw new InvalidDataException("Conflicting unresolved archive retained without replacement.");
                }
                else
                {
                    if (original == null) return false;
                    var archive = new UnresolvedGroupArchive
                    {
                        OriginalGroupJson = expectedJson, ConfirmationAuditJson = audit, ArchivedAt = _utcNow(),
                    };
                    WriteUnresolvedArchiveLocked(expected, archive);
                }
                // Re-read after the durable immutable archive. Never remove a changed hot group.
                groups = ReadObservedGroupsLocked(includeArchived: true);
                original = groups.SingleOrDefault(group => ObservedStorageKey(group) == key);
                if (original != null)
                {
                    if (JsonSerializer.Serialize(original, EpharmJson.Options) != expectedJson)
                        throw new InvalidDataException("Observed group changed during unresolved preservation.");
                    WriteObservedGroupsLocked(groups.Where(group => ObservedStorageKey(group) != key).ToArray());
                }
                return true;
            }
        }

        public void RetireObservedGroup(StandardNObservedReceiptGroup group)
        {
            ValidateObservedGroup(group);
            if (!group.PrintObserved || group.Snapshot.Documents!.Any(document => !StandardNReceiptProjection.IsResolvedPhysicalDocument(group, document)))
                throw new InvalidDataException("An unconfirmed observed group cannot be retired.");
            lock (_gate)
            {
                using var mutation = LockObservedMutations();
                var groups = ReadObservedGroupsLocked();
                var key = ObservedStorageKey(group);
                var original = groups.FirstOrDefault(old => ObservedStorageKey(old) == key);
                if (original == null) return;
                ValidateObservedTransition(original, group);
                WriteObservedGroupsLocked(groups.Where(old => ObservedStorageKey(old) != key).ToArray());
            }
        }

        private static void ValidateObservedTransition(StandardNObservedReceiptGroup original, StandardNObservedReceiptGroup group)
        {
            if (original.CheckoutSessionId != group.CheckoutSessionId || original.PharmacistId != group.PharmacistId ||
                original.SourceNamespace != group.SourceNamespace ||
                original.PharmacistName != group.PharmacistName || original.PrintObserved && !group.PrintObserved ||
                original.QueuedDocumentIds.Except(group.QueuedDocumentIds).Any() ||
                original.ResolvedEmptyDocumentIds.Except(group.ResolvedEmptyDocumentIds).Any() ||
                original.ObservedActiveDocumentIds.Except(group.ObservedActiveDocumentIds).Any() ||
                original.AnchoredPrintCueIds.Except(group.AnchoredPrintCueIds).Any() ||
                original.InitiallyPostedDocumentIds.Except(group.InitiallyPostedDocumentIds).Any() ||
                original.Snapshot.Documents!.Select(document => document.DocumentId).Except(
                    group.Snapshot.Documents!.Select(document => document.DocumentId)).Any() ||
                original.PrintDocumentTimes.Any(entry => !group.PrintDocumentTimes.TryGetValue(entry.Key, out var time) || time != entry.Value))
                throw new InvalidDataException("Observed receipt provenance cannot be reassigned or rolled back.");
        }

        private static string ObservedStorageKey(StandardNObservedReceiptGroup group) =>
            group.PharmacyId + "\0" + group.Snapshot.SessionId + ":" + group.Snapshot.DocumentId + ":" +
            group.Snapshot.LinkId + ":" + StaffSessionResolver.CanonicalComputer(group.Snapshot.WorkstationName);

        private List<StandardNObservedReceiptGroup> ReadObservedGroupsLocked(bool includeArchived = false,
            UnresolvedArchiveIndex? archiveIndex = null)
        {
            if (!Directory.Exists(_observedGroupsRoot)) return new();
            RejectLink(_observedGroupsRoot);
            var path = Path.Combine(_observedGroupsRoot, "groups.json");
            var files = Directory.EnumerateFileSystemEntries(_observedGroupsRoot).Take(34).ToArray();
            if (files.Length >= 34 || files.Any(file => Path.GetFileName(file) != "groups.json" &&
                    !Path.GetFileName(file).StartsWith("groups.json.tmp-", StringComparison.Ordinal)))
                throw new InvalidDataException("Unknown observed receipt files retained; automatic replacement is forbidden.");
            foreach (var file in files) RejectLink(file);
            if (!File.Exists(path))
            {
                if (files.Length > 0) throw new InvalidDataException("Observed receipt commit is incomplete; files retained.");
                return new();
            }
            if (new FileInfo(path).Length > 8 * 1024 * 1024) throw new InvalidDataException("Observed receipt file bound exceeded.");
            var envelope = JsonSerializer.Deserialize<ObservedGroupEnvelope>(File.ReadAllText(path), EpharmJson.Options)
                           ?? throw new InvalidDataException("Observed receipt envelope is unavailable.");
            if (envelope.SchemaVersion != 1 || envelope.PayloadJson == null ||
                HashBytes(Encoding.UTF8.GetBytes(envelope.PayloadJson)) != envelope.Sha256)
                throw new InvalidDataException("Observed receipt checksum or schema is invalid.");
            var groups = JsonSerializer.Deserialize<List<StandardNObservedReceiptGroup>>(envelope.PayloadJson, EpharmJson.Options)
                         ?? throw new InvalidDataException("Observed receipt payload is unavailable.");
            if (groups.Count > 32 || groups.Select(ObservedStorageKey).Distinct().Count() != groups.Count)
                throw new InvalidDataException("Observed receipt identities or bound are invalid.");
            foreach (var group in groups) ValidateObservedGroup(group);
            if (includeArchived) return groups;
            archiveIndex ??= ReadUnresolvedArchiveIndexLocked();
            return groups.Where(group =>
            {
                // Only an archive of this very receipt can conflict with it. A sibling receipt that merely shares the
                // archived checkout session is its own physical evidence: it stays hot (INK-263, the till went blind).
                var archives = PhysicalArchives(group, FindUnresolvedArchivesLocked(group, archiveIndex));
                if (archives.Count == 0) return true;
                if (archives.Count != 1 || archives[0].OriginalGroupJson != JsonSerializer.Serialize(group, EpharmJson.Options))
                    throw new InvalidDataException("An archived observed identity conflicts with hot evidence; files retained.");
                return false; // Archive committed before a crash: never restore this checkout as fresh.
            }).ToList();
        }

        private void WriteObservedGroupsLocked(IReadOnlyList<StandardNObservedReceiptGroup> groups)
        {
            var payload = JsonSerializer.Serialize(groups.OrderBy(ObservedStorageKey, StringComparer.Ordinal), EpharmJson.Options);
            var envelope = new ObservedGroupEnvelope
            { SchemaVersion = 1, PayloadJson = payload, Sha256 = HashBytes(Encoding.UTF8.GetBytes(payload)) };
            var json = JsonSerializer.Serialize(envelope, EpharmJson.Options);
            if (Encoding.UTF8.GetByteCount(json) > 8 * 1024 * 1024)
                throw new InvalidDataException("Observed receipt file bound exceeded.");
            Directory.CreateDirectory(_observedGroupsRoot);
            RejectLink(_observedGroupsRoot);
            var path = Path.Combine(_observedGroupsRoot, "groups.json");
            if (File.Exists(path) && File.ReadAllText(path) == json) return;
            WriteJsonAtomic(path, envelope, durable: true);
        }

        private static void ValidateObservedGroup(StandardNObservedReceiptGroup group)
        {
            var snapshot = group.Snapshot;
            if (group.SchemaVersion != 1 || string.IsNullOrWhiteSpace(group.PharmacyId) || group.PharmacyId.Length > 128 ||
                snapshot == null || snapshot.DocumentId <= 0 || snapshot.SessionId <= 0 ||
                snapshot.Pharmacist == null || snapshot.Pharmacist.SessionId != snapshot.SessionId ||
                StaffSessionResolver.CanonicalComputer(snapshot.WorkstationName).Length == 0 ||
                string.IsNullOrWhiteSpace(group.PharmacistId) || group.PharmacistId != snapshot.Pharmacist.Id ||
                string.IsNullOrWhiteSpace(group.CheckoutSessionId) || group.CheckoutSessionId.Length > 128 ||
                group.CheckoutSessionId.Any(char.IsControl) || snapshot.Documents == null ||
                group.SourceNamespace != null && (group.SourceNamespace.Length != 64 || group.SourceNamespace.Any(ch => !IsLowerHex(ch))) ||
                snapshot.Documents.Count is < 1 or > StandardNReceiptProjection.MaxDocuments ||
                snapshot.Lines == null || snapshot.Lines.Count > StandardNReceiptProjection.MaxLines ||
                group.QueuedDocumentIds == null || group.PrintDocumentTimes == null || group.ResolvedEmptyDocumentIds == null ||
                group.ObservedActiveDocumentIds == null || group.AnchoredPrintCueIds == null || group.InitiallyPostedDocumentIds == null)
                throw new InvalidDataException("Observed receipt identity or bounds are invalid.");
            var ids = snapshot.Documents.Select(document => document.DocumentId).ToHashSet();
            if (ids.Count != snapshot.Documents.Count || !ids.Contains(snapshot.DocumentId) ||
                snapshot.Documents.Any(document => document.DocumentId <= 0 || document.SessionId != snapshot.SessionId ||
                    (snapshot.LinkId is > 0 ? document.LinkId != snapshot.LinkId : document.DocumentId != snapshot.DocumentId || document.LinkId is > 0)) ||
                snapshot.LinkId is > 0 && snapshot.LinkId != snapshot.DocumentId ||
                snapshot.Lines.Any(line => !line.SourceDocumentId.HasValue || !ids.Contains(line.SourceDocumentId.Value)) ||
                group.QueuedDocumentIds.Any(id => !ids.Contains(id)) || group.QueuedDocumentIds.Distinct().Count() != group.QueuedDocumentIds.Count ||
                group.QueuedDocumentIds.Count > 0 && !group.PrintObserved ||
                group.PrintObserved != (group.PrintDocumentTimes.Count > 0) ||
                group.PrintObserved != (group.AnchoredPrintCueIds.Count > 0) ||
                group.ObservedActiveDocumentIds.Any(id => !ids.Contains(id)) ||
                group.ObservedActiveDocumentIds.Distinct().Count() != group.ObservedActiveDocumentIds.Count ||
                group.InitiallyPostedDocumentIds.Any(id => !ids.Contains(id) || group.ObservedActiveDocumentIds.Contains(id)) ||
                group.InitiallyPostedDocumentIds.Distinct().Count() != group.InitiallyPostedDocumentIds.Count ||
                group.AnchoredPrintCueIds.Count > StandardNReceiptProjection.MaxDocuments ||
                group.AnchoredPrintCueIds.Any(id => !Guid.TryParseExact(id, "N", out _)) ||
                group.AnchoredPrintCueIds.Distinct().Count() != group.AnchoredPrintCueIds.Count ||
                group.PrintDocumentTimes.Keys.Any(id => !ids.Contains(id)) ||
                group.PrintDocumentTimes.Keys.Any(id => !group.ObservedActiveDocumentIds.Contains(id)) ||
                group.QueuedDocumentIds.Any(id => !group.PrintDocumentTimes.ContainsKey(id)) ||
                group.ResolvedEmptyDocumentIds.Any(id => !ids.Contains(id) || !group.PrintDocumentTimes.ContainsKey(id) || group.QueuedDocumentIds.Contains(id)) ||
                group.ResolvedEmptyDocumentIds.Distinct().Count() != group.ResolvedEmptyDocumentIds.Count ||
                group.PendingPrint is { } cue && (cue.CandidateDocumentIds == null || cue.CandidateDocumentIds.Count is < 1 or > StandardNReceiptProjection.MaxDocuments ||
                    !Guid.TryParseExact(cue.CueId, "N", out _) || cue.CandidateDocumentIds.Any(id => !group.ObservedActiveDocumentIds.Contains(id)) ||
                    cue.CandidateDocumentIds.Distinct().Count() != cue.CandidateDocumentIds.Count))
                throw new InvalidDataException("Observed receipt physical membership is invalid.");
        }

        private void ValidateUnresolvedCandidate(StandardNObservedReceiptGroup group)
        {
            if (group.PrintObserved || group.PendingPrint != null || group.PrintDocumentTimes.Count != 0 ||
                group.AnchoredPrintCueIds.Count != 0 || group.QueuedDocumentIds.Count != 0 ||
                group.ResolvedEmptyDocumentIds.Count != 0 || group.InitiallyPostedDocumentIds.Count != 0 ||
                group.Snapshot.Documents!.Any(document => document.Status != 0 || document.DocumentType != 3 ||
                    document.FinalDetailsRead || document.PostedAt != null || document.OriginalReceipt != null ||
                    !string.IsNullOrWhiteSpace(document.DeviceNumber) || document.FiscalNumber is > 0 || document.FiscalShift is > 0))
                throw new InvalidDataException("Print, posted, unknown or queued receipt evidence cannot be archived as unresolved absence.");
            var saleIds = group.Snapshot.Documents!.Select(document => ReceiptSaleId.Create(group.PharmacyId, document.DocumentId, group.CheckoutSessionId))
                .Append(ReceiptSaleId.Create(group.PharmacyId, null, group.CheckoutSessionId));
            foreach (var id in saleIds)
            {
                foreach (var root in new[] { _pendingRoot, _quarantineRoot, _legacyUnconfirmedRoot })
                    if (Directory.Exists(Path.Combine(root, SafeId(id))) || File.Exists(Path.Combine(root, SafeId(id))))
                        throw new InvalidDataException("Preserved sale/queue evidence prevents unresolved archival.");
                var active = Path.Combine(_activeRoot, SafeId(id));
                if (Directory.Exists(active) && (File.Exists(Path.Combine(active, MetadataFileName)) ||
                    File.Exists(Path.Combine(active, DeliveryFileName)) || File.Exists(Path.Combine(active, FiscalQueuedFileName)) ||
                    File.Exists(Path.Combine(active, FiscalDeliveryFileName)) || File.Exists(Path.Combine(active, PayloadFileName)) &&
                    ReceiptFinalizationRules.IsConfirmedPrint(ReadSale(active).CaptureSource)))
                    throw new InvalidDataException("Active fiscal/paid receipt evidence prevents unresolved archival.");
            }
        }

        private static bool IsLowerHex(char ch) => ch is >= '0' and <= '9' or >= 'a' and <= 'f';
        private FileStream LockObservedMutations()
        {
            RejectLink(_receiptRoot);
            var path = Path.Combine(_receiptRoot, "observed-groups.lock");
            if (File.Exists(path)) RejectLink(path);
            var stream = new FileStream(path, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
            try
            {
                if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(path, UnixFileMode.UserRead | UnixFileMode.UserWrite);
                return stream;
            }
            catch { stream.Dispose(); throw; }
        }
        private static string UnresolvedArchiveName(StandardNObservedReceiptGroup group) =>
            HashBytes(Encoding.UTF8.GetBytes(ObservedStorageKey(group))) + "-" + HashBytes(Encoding.UTF8.GetBytes(group.CheckoutSessionId)) + ".json";
        private static bool IsUnresolvedArchiveName(string name) => name.Length == 134 && name[64] == '-' &&
            name.EndsWith(".json", StringComparison.Ordinal) && name[..64].All(IsLowerHex) && name.Substring(65, 64).All(IsLowerHex);

        private IReadOnlyList<string> UnresolvedArchiveFilesLocked(bool validateAll = false)
        {
            if (!Directory.Exists(_unresolvedGroupsRoot))
            {
                if (File.Exists(_unresolvedGroupsRoot) || global::CustomerDisplay.Services.Compat.FrameworkCompat.IsLinkedDirectory(_unresolvedGroupsRoot))
                    throw new InvalidDataException("Unresolved archive root is not a physical directory.");
                return Array.Empty<string>();
            }
            RejectLink(_receiptRoot); RejectLink(_unresolvedGroupsRoot);
            var files = Directory.EnumerateFileSystemEntries(_unresolvedGroupsRoot).Take(MaximumUnresolvedArchives + 1).ToArray();
            long bytes = 0;
            if (files.Length > MaximumUnresolvedArchives) throw new InvalidDataException("Unresolved archive count bound exceeded; files retained.");
            foreach (var path in files)
            {
                var name = Path.GetFileName(path);
                var split = name.IndexOf(".tmp-", StringComparison.Ordinal);
                var temporary = split > 0 && IsUnresolvedArchiveName(name[..split]) && Guid.TryParseExact(name[(split + 5)..], "N", out _);
                if (!IsUnresolvedArchiveName(name) && !temporary)
                    throw new InvalidDataException("Unknown or oversized unresolved archive retained without replacement.");
                if (validateAll)
                {
                    RejectLink(path);
                    if (Directory.Exists(path) || new FileInfo(path).Length > MaximumUnresolvedEntryBytes)
                        throw new InvalidDataException("Linked or oversized unresolved archive retained without replacement.");
                    bytes += new FileInfo(path).Length;
                }
            }
            if (bytes > MaximumUnresolvedArchiveBytes) throw new InvalidDataException("Unresolved archive byte bound exceeded; files retained.");
            return files;
        }

        private UnresolvedArchiveIndex ReadUnresolvedArchiveIndexLocked()
        {
            var index = new UnresolvedArchiveIndex();
            foreach (var path in UnresolvedArchiveFilesLocked())
            {
                var name = Path.GetFileName(path);
                if (!IsUnresolvedArchiveName(name)) continue;
                foreach (var key in new[] { "p:" + name[..64], "c:" + name.Substring(65, 64) })
                {
                    if (!index.Paths.TryGetValue(key, out var paths)) index.Paths[key] = paths = new();
                    paths.Add(path);
                }
            }
            return index;
        }

        private static List<UnresolvedGroupArchive> FindUnresolvedArchivesLocked(StandardNObservedReceiptGroup group,
            UnresolvedArchiveIndex index)
        {
            var name = UnresolvedArchiveName(group);
            var paths = new[] { "p:" + name[..64], "c:" + name.Substring(65, 64) }
                .Where(index.Paths.ContainsKey).SelectMany(key => index.Paths[key]).Distinct(StringComparer.Ordinal);
            return paths.Select(path =>
            {
                if (!index.Verified.TryGetValue(path, out var archive)) index.Verified[path] = archive = ReadUnresolvedArchive(path);
                return archive;
            }).ToList();
        }

        /// <summary>The archives of this very receipt (same storage identity), not of another receipt of its checkout.</summary>
        private static List<UnresolvedGroupArchive> PhysicalArchives(StandardNObservedReceiptGroup group,
            IReadOnlyList<UnresolvedGroupArchive> archives)
        {
            var key = ObservedStorageKey(group);
            return archives.Where(archive =>
            {
                var original = JsonSerializer.Deserialize<StandardNObservedReceiptGroup>(archive.OriginalGroupJson, EpharmJson.Options);
                return original == null || ObservedStorageKey(original) == key;
            }).ToList();
        }

        private sealed class UnresolvedArchiveIndex
        {
            public Dictionary<string, List<string>> Paths { get; } = new(StringComparer.Ordinal);
            public Dictionary<string, UnresolvedGroupArchive> Verified { get; } = new(StringComparer.Ordinal);
        }

        private static string CanonicalUnresolvedAudit(string value)
        {
            if (string.IsNullOrWhiteSpace(value) || Encoding.UTF8.GetByteCount(value) > 64 * 1024)
                throw new InvalidDataException("Unresolved confirmation audit is missing or oversized.");
            using var document = JsonDocument.Parse(value);
            if (document.RootElement.ValueKind != JsonValueKind.Object)
                throw new InvalidDataException("Unresolved confirmation audit must be an object.");
            return JsonSerializer.Serialize(document.RootElement, EpharmJson.Options);
        }

        private static UnresolvedGroupArchive ReadUnresolvedArchive(string path)
        {
            RejectLink(path);
            if (Directory.Exists(path) || new FileInfo(path).Length > MaximumUnresolvedEntryBytes)
                throw new InvalidDataException("Unresolved archive entry is invalid or oversized.");
            var envelope = JsonSerializer.Deserialize<ObservedGroupEnvelope>(File.ReadAllText(path), EpharmJson.Options)
                ?? throw new InvalidDataException("Unresolved archive is unavailable.");
            if (envelope.SchemaVersion != 1 || envelope.PayloadJson == null || HashBytes(Encoding.UTF8.GetBytes(envelope.PayloadJson)) != envelope.Sha256)
                throw new InvalidDataException("Unresolved archive checksum is invalid.");
            var archive = JsonSerializer.Deserialize<UnresolvedGroupArchive>(envelope.PayloadJson, EpharmJson.Options)
                ?? throw new InvalidDataException("Unresolved archive payload is unavailable.");
            if (archive.SchemaVersion != 1 || archive.Reason != "source_disappeared_unresolved" || archive.ArchivedAt == default ||
                CanonicalUnresolvedAudit(archive.ConfirmationAuditJson) != archive.ConfirmationAuditJson)
                throw new InvalidDataException("Unresolved archive identity or audit is invalid.");
            var original = JsonSerializer.Deserialize<StandardNObservedReceiptGroup>(archive.OriginalGroupJson, EpharmJson.Options)
                ?? throw new InvalidDataException("Unresolved archive original group is unavailable.");
            ValidateObservedGroup(original);
            ValidateUnresolvedAudit(original, archive.ConfirmationAuditJson);
            if (Path.GetFileName(path) != UnresolvedArchiveName(original) || JsonSerializer.Serialize(original, EpharmJson.Options) != archive.OriginalGroupJson)
                throw new InvalidDataException("Unresolved archive does not match its immutable physical/checkout identity.");
            return archive;
        }

        private static void ValidateUnresolvedAudit(StandardNObservedReceiptGroup original, string auditJson)
        {
            using var audit = JsonDocument.Parse(auditJson);
            if (!audit.RootElement.TryGetProperty("reason", out var reason) || reason.GetString() != "source_disappeared_unresolved" ||
                !audit.RootElement.TryGetProperty("first", out var firstValue) || !audit.RootElement.TryGetProperty("second", out var secondValue))
                throw new InvalidDataException("Unresolved archive requires two original-source observations.");
            var first = firstValue.Deserialize<StandardNUnpaidGroupAbsenceProof>(EpharmJson.Options);
            var second = secondValue.Deserialize<StandardNUnpaidGroupAbsenceProof>(EpharmJson.Options);
            var fingerprint = StandardNUnpaidGroupAbsenceProof.Fingerprint(original);
            if (first == null || second == null || first.SourceNamespace == null || first.SourceNamespace.Length != 64 ||
                first.SourceNamespace.Any(ch => !IsLowerHex(ch)) || second.SourceNamespace != first.SourceNamespace ||
                original.SourceNamespace != null && original.SourceNamespace != first.SourceNamespace ||
                first.GroupFingerprint != fingerprint || second.GroupFingerprint != fingerprint ||
                first.DatabaseTransactionId <= 0 || second.DatabaseTransactionId <= 0 || first.DatabaseTransactionId == second.DatabaseTransactionId ||
                first.DatabaseObservedAt == default || second.DatabaseObservedAt - first.DatabaseObservedAt < TimeSpan.FromSeconds(1))
                throw new InvalidDataException("Unresolved observations do not prove the same unchanged original source/group.");
        }

        private void WriteUnresolvedArchiveLocked(StandardNObservedReceiptGroup group, UnresolvedGroupArchive archive)
        {
            RejectLink(_receiptRoot);
            Directory.CreateDirectory(_unresolvedGroupsRoot); RejectLink(_unresolvedGroupsRoot);
            if (OperatingSystem.IsWindows())
            {
                var acl = new DirectorySecurity(); acl.SetAccessRuleProtection(true, false);
                foreach (var sid in new[] { WindowsIdentity.GetCurrent().User!, new SecurityIdentifier(WellKnownSidType.LocalSystemSid, null) })
                    acl.AddAccessRule(new FileSystemAccessRule(sid, FileSystemRights.FullControl,
                        InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit, PropagationFlags.None, AccessControlType.Allow));
                new DirectoryInfo(_unresolvedGroupsRoot).SetAccessControl(acl);
            }
            else File.SetUnixFileMode(_unresolvedGroupsRoot, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
            var payload = JsonSerializer.Serialize(archive, EpharmJson.Options);
            var bytes = JsonSerializer.SerializeToUtf8Bytes(new ObservedGroupEnvelope
            { SchemaVersion = 1, PayloadJson = payload, Sha256 = HashBytes(Encoding.UTF8.GetBytes(payload)) }, EpharmJson.Options);
            var files = UnresolvedArchiveFilesLocked(validateAll: true);
            if (bytes.Length > MaximumUnresolvedEntryBytes || files.Count >= MaximumUnresolvedArchives ||
                files.Sum(path => new FileInfo(path).Length) + bytes.Length > MaximumUnresolvedArchiveBytes)
                throw new InvalidDataException("Unresolved archive capacity exhausted; hot evidence retained.");
            var target = Path.Combine(_unresolvedGroupsRoot, UnresolvedArchiveName(group));
            var temporary = target + ".tmp-" + Guid.NewGuid().ToString("N");
            try
            {
                using (var stream = new FileStream(temporary, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                {
                    if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(temporary, UnixFileMode.UserRead | UnixFileMode.UserWrite);
                    stream.Write(bytes); stream.Flush(flushToDisk: true);
                }
                File.Move(temporary, target); // Never replace an existing immutable archive.
                var stored = ReadUnresolvedArchive(target);
                if (stored.OriginalGroupJson != archive.OriginalGroupJson || stored.ConfirmationAuditJson != archive.ConfirmationAuditJson)
                    throw new InvalidDataException("Unresolved archive read-back differs; hot evidence retained.");
            }
            finally { if (File.Exists(temporary)) File.Delete(temporary); }
        }

        private sealed class UnresolvedGroupArchive
        {
            public int SchemaVersion { get; set; } = 1;
            public string Reason { get; set; } = "source_disappeared_unresolved";
            public DateTimeOffset ArchivedAt { get; set; }
            public string OriginalGroupJson { get; set; } = "";
            public string ConfirmationAuditJson { get; set; } = "";
        }

        private static string HashBytes(byte[] bytes) => Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant();

        private sealed class ObservedGroupEnvelope
        {
            public int SchemaVersion { get; set; }
            public string? PayloadJson { get; set; }
            public string? Sha256 { get; set; }
        }

        /// <summary>
        /// Finalizes the observed sale without touching the KKM. Exact artifact validation runs on
        /// the background refresh so payment/printing never waits on file hashing or an OFD source.
        /// </summary>
        public FiscalReceiptCaptureResult Complete(SaleReport sale)
        {
            if (sale == null) throw new ArgumentNullException(nameof(sale));
            lock (_gate)
            {
                var safeId = SafeId(sale.SaleId);
                var finalDir = Path.Combine(_pendingRoot, safeId);
                if (Directory.Exists(finalDir))
                {
                    var existing = ReadSale(finalDir);
                    // The legacy stable id is pharmacy + DOCS.ID, not database/session.
                    // A known collision must not overwrite the outbox or acknowledge/retire
                    // a different native receipt using this sale's immutable pending/ACK.
                    if (existing.SellerSource != null && sale.SellerSource != null &&
                        existing.SellerSource != sale.SellerSource)
                        throw new InvalidDataException("Receipt source identity conflicts with the preserved sale; unresolved receipt retained.");
                    if (ReceiptFinalizationRules.IsKnownUnconfirmedLegacySource(existing.CaptureSource) &&
                        ReceiptFinalizationRules.IsConfirmedPrint(sale.CaptureSource) &&
                        !TryReadStoredMetadata(finalDir, out _))
                    {
                        if (!ReceiptFinalizationRules.IsSamePhysicalSaleConfirmedAfterLegacyFailure(existing, sale))
                            throw new InvalidDataException("Confirmed sale does not match preserved physical receipt identity.");
                        PreserveUnconfirmedPending(finalDir, safeId);
                        // The original ACK is retained in the immutable archive. It cannot
                        // acknowledge the later real print of this same physical document.
                        File.Delete(Path.Combine(finalDir, DeliveryFileName));
                        WriteStatusIfChanged(finalDir, "waiting", "authoritative fiscal PDF/PNG has not been validated yet");
                        sale.ArtifactFormat = null;
                        WriteJsonAtomic(Path.Combine(finalDir, PayloadFileName), sale, durable: true);
                    }
                    RemoveLegacyReconstruction(finalDir, existing);
                    DeleteDirectoryQuietly(Path.Combine(_activeRoot, safeId));
                    return CurrentResult(finalDir);
                }

                var stagingDir = Path.Combine(_pendingRoot, $".{safeId}.tmp-{Guid.NewGuid():N}");
                Directory.CreateDirectory(stagingDir);
                try
                {
                    // No artifactFormat is claimed until an exact source passes validation.
                    sale.ArtifactFormat = null;
                    WriteJsonAtomic(Path.Combine(stagingDir, PayloadFileName), sale);
                    WriteStatusIfChanged(
                        stagingDir,
                        "waiting",
                        "authoritative fiscal PDF/PNG has not been validated yet");
                    Directory.Move(stagingDir, finalDir);
                    DeleteDirectoryQuietly(Path.Combine(_activeRoot, safeId));
                    return new FiscalReceiptCaptureResult
                    {
                        Status = FiscalReceiptCaptureStatus.WaitingForAuthoritativeSource,
                        Reason = "authoritative fiscal PDF/PNG has not been validated yet",
                    };
                }
                catch
                {
                    DeleteDirectoryQuietly(stagingDir);
                    throw;
                }
            }
        }

        /// <summary>
        /// Polls the exact-source inbox. Newly enriched sales are re-enqueued with the same stable
        /// id; backend idempotency updates fiscal metadata without duplicating the sale.
        /// </summary>
        public FiscalReceiptRefreshResult RefreshFiscalArtifacts(OfflineOutbox? outbox = null)
        {
            lock (_gate)
            {
                var captured = 0;
                var waiting = 0;
                var rejected = 0;
                foreach (var dir in PendingDirectories())
                {
                    try
                    {
                        if (TryReadStoredMetadata(dir, out var storedMetadata))
                        {
                            if (File.Exists(Path.Combine(dir, HandoffCleanedFileName)) &&
                                (File.Exists(Path.Combine(dir, FiscalQueuedFileName)) ||
                                 File.Exists(Path.Combine(dir, FiscalDeliveryFileName))))
                            {
                                continue;
                            }

                            var storedSale = ReadSale(dir);
                            VerifyStoredArtifact(dir, storedSale, storedMetadata!);
                            if (!SaleContainsFiscalMetadata(storedSale, storedMetadata!))
                            {
                                ApplyFiscalMetadata(
                                    storedSale,
                                    storedMetadata!.Manifest,
                                    storedMetadata.Sha256,
                                    FileFormat(storedMetadata.StoredFileName));
                                WriteJsonAtomic(Path.Combine(dir, PayloadFileName), storedSale);
                            }
                            CleanupAcceptedHandoff(dir, storedMetadata!);
                            TryEnqueueFiscalMetadata(outbox, storedSale);
                            continue;
                        }
                        var sale = ReadSale(dir);
                        RemoveLegacyReconstruction(dir, sale);
                        var result = TryAttachFiscalArtifact(dir, sale);
                        switch (result.Status)
                        {
                            case FiscalReceiptCaptureStatus.Stored:
                                captured++;
                                TryEnqueueFiscalMetadata(outbox, ReadSale(dir));
                                break;
                            case FiscalReceiptCaptureStatus.Rejected:
                                rejected++;
                                break;
                            default:
                                waiting++;
                                break;
                        }
                    }
                    catch (Exception ex)
                    {
                        Quarantine(dir, ex);
                    }
                }

                return new FiscalReceiptRefreshResult
                {
                    Captured = captured,
                    Waiting = waiting,
                    Rejected = rejected,
                    Cleaned = CleanupCompletedArtifactsLocked(),
                };
            }
        }

        /// <summary>
        /// Re-enqueues crash-surviving sales. A stored fiscal artifact is hash-checked before the
        /// directory is trusted; damaged local evidence is quarantined rather than silently sent.
        /// </summary>
        public int RecoverPending(OfflineOutbox outbox)
        {
            if (outbox == null) throw new ArgumentNullException(nameof(outbox));
            lock (_gate)
            {
                RecoverStagingDirectories();
                CleanupStaleActiveDrafts();
                var recovered = 0;
                foreach (var dir in PendingDirectories())
                {
                    try
                    {
                        var sale = ReadSale(dir);
                        if (TryReadStoredMetadata(dir, out var metadata))
                        {
                            VerifyStoredArtifact(dir, sale, metadata!);
                            ApplyFiscalMetadata(sale, metadata!.Manifest, metadata.Sha256, FileFormat(metadata.StoredFileName));
                            WriteJsonAtomic(Path.Combine(dir, PayloadFileName), sale);
                            CleanupAcceptedHandoff(dir, metadata);
                            if (TryEnqueueFiscalMetadata(outbox, sale, force: true)) recovered++;
                        }
                        else
                        {
                            // Keep old, unconfirmed evidence byte-for-byte. A document switch or
                            // disappearance was never payment proof, even if an old client put
                            // it in pending. Only the verified fiscal branch above may recover it.
                            if (ReceiptFinalizationRules.IsKnownUnconfirmedLegacySource(sale.CaptureSource)) continue;
                            RemoveLegacyReconstruction(dir, sale);
                            if (!File.Exists(Path.Combine(dir, DeliveryFileName)) && TryEnqueueSale(outbox, sale)) recovered++;
                        }
                    }
                    catch (Exception ex)
                    {
                        Quarantine(dir, ex);
                    }
                }
                CleanupCompletedArtifactsLocked();
                return recovered;
            }
        }

        public void MarkSaleDelivered(string saleId)
        {
            lock (_gate)
            {
                var path = Path.Combine(_pendingRoot, SafeId(saleId));
                if (!Directory.Exists(path)) return;
                var marker = Path.Combine(path, DeliveryFileName);
                if (!File.Exists(marker))
                {
                    WriteJsonAtomic(marker, new DeliveryMarker { SaleId = saleId, DeliveredAt = _utcNow() });
                    _log?.Invoke($"Backend подтвердил продажу {saleId}; фискальный оригинал хранится до истечения retention");
                }
                CleanupCompletedArtifactsLocked();
            }
        }

        public void MarkFiscalMetadataDelivered(string saleId, string sha256)
        {
            lock (_gate)
            {
                var path = Path.Combine(_pendingRoot, SafeId(saleId));
                if (!Directory.Exists(path) || !TryReadStoredMetadata(path, out var metadata)) return;
                if (!string.Equals(metadata!.Sha256, sha256, StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException("backend ACK hash does not match the stored fiscal artifact");

                var marker = Path.Combine(path, FiscalDeliveryFileName);
                if (!File.Exists(marker))
                {
                    WriteJsonAtomic(marker, new DeliveryMarker
                    {
                        SaleId = saleId,
                        Sha256 = metadata.Sha256,
                        DeliveredAt = _utcNow(),
                    });
                    _log?.Invoke($"Backend подтвердил фискальные метаданные: sale={saleId}, sha256={metadata.Sha256}");
                }
                CleanupCompletedArtifactsLocked();
            }
        }

        public int CleanupCompletedArtifacts()
        {
            lock (_gate) return CleanupCompletedArtifactsLocked();
        }

        public void DiscardDraft(string saleId)
        {
            lock (_gate)
            {
                DeleteDirectoryQuietly(Path.Combine(_activeRoot, SafeId(saleId)));
            }
        }

        private FiscalReceiptCaptureResult TryAttachFiscalArtifact(string dir, SaleReport sale)
        {
            var lookup = _source.Find(sale);
            if (lookup.Status == FiscalReceiptLookupStatus.NotReady)
            {
                if (!ReceiptFinalizationRules.IsKnownUnconfirmedLegacySource(sale.CaptureSource))
                    WriteStatusIfChanged(dir, "waiting", lookup.Reason);
                return new FiscalReceiptCaptureResult
                {
                    Status = FiscalReceiptCaptureStatus.WaitingForAuthoritativeSource,
                    Reason = lookup.Reason,
                };
            }
            if (lookup.Status == FiscalReceiptLookupStatus.Rejected)
            {
                if (!ReceiptFinalizationRules.IsKnownUnconfirmedLegacySource(sale.CaptureSource) &&
                    WriteStatusIfChanged(dir, "rejected", lookup.Reason))
                    _log?.Invoke($"Фискальный источник отклонён для sale={sale.SaleId}: {lookup.Reason}");
                return new FiscalReceiptCaptureResult
                {
                    Status = FiscalReceiptCaptureStatus.Rejected,
                    Reason = lookup.Reason,
                };
            }

            var manifest = lookup.Manifest ?? throw new InvalidDataException("ready source has no manifest");
            var sourcePath = lookup.DocumentPath ?? throw new InvalidDataException("ready source has no document path");
            var format = lookup.Format ?? throw new InvalidDataException("ready source has no artifact format");
            var sha256 = lookup.Sha256 ?? throw new InvalidDataException("ready source has no artifact hash");
            var storedFileName = "fiscal-receipt." + format;
            var storedPath = Path.Combine(dir, storedFileName);
            var tempPath = Path.Combine(dir, $".{storedFileName}.tmp-{Guid.NewGuid():N}");

            try
            {
                CopyDurably(sourcePath, tempPath);
                var copiedSha = HashFile(tempPath);
                if (!string.Equals(copiedSha, sha256, StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException("fiscal artifact changed while it was copied");
                File.Move(tempPath, storedPath, overwrite: true);

                var metadata = new StoredFiscalReceiptMetadata
                {
                    StoredFileName = storedFileName,
                    Sha256 = copiedSha,
                    SourceManifestFileName = Path.GetFileName(lookup.ManifestPath ?? ""),
                    StoredAt = _utcNow(),
                    Manifest = manifest,
                };
                WriteJsonAtomic(Path.Combine(dir, MetadataFileName), metadata);
                ApplyFiscalMetadata(sale, manifest, copiedSha, format);
                WriteJsonAtomic(Path.Combine(dir, PayloadFileName), sale);
                WriteStatusIfChanged(dir, "stored", null);
                CleanupAcceptedHandoff(dir, metadata);
                _log?.Invoke(
                    $"Фискальный оригинал сохранён: sale={sale.SaleId}, doc={manifest.FiscalDocumentNumber}, " +
                    $"format={format}, sha256={copiedSha}");
                return new FiscalReceiptCaptureResult
                {
                    Status = FiscalReceiptCaptureStatus.Stored,
                    StoredPath = storedPath,
                };
            }
            finally
            {
                try { if (File.Exists(tempPath)) File.Delete(tempPath); }
                catch { }
            }
        }

        private static void ApplyFiscalMetadata(
            SaleReport sale,
            FiscalReceiptManifest manifest,
            string sha256,
            string format)
        {
            sale.ArtifactFormat = format;
            sale.ArtifactSha256 = sha256;
            sale.ArtifactSource = manifest.SourceSystem.Trim();
            sale.FiscalId = manifest.FiscalDocumentNumber.Trim();
            sale.FiscalSign = manifest.FiscalSign.Trim();
            sale.CashRegisterRegistrationNumber = manifest.CashRegisterRegistrationNumber.Trim();
            sale.OfdName = manifest.OfdName.Trim();
            if (!string.IsNullOrWhiteSpace(manifest.Shift)) sale.Shift = manifest.Shift.Trim();
            if (!string.IsNullOrWhiteSpace(manifest.Cashier)) sale.Cashier = manifest.Cashier.Trim();
        }

        private void RemoveLegacyReconstruction(string dir, SaleReport sale)
        {
            // Withheld legacy evidence must also survive the periodic fiscal refresh unchanged.
            if (ReceiptFinalizationRules.IsKnownUnconfirmedLegacySource(sale.CaptureSource)) return;
            if (TryReadStoredMetadata(dir, out _)) return;
            var changed = false;
            var legacyPath = Path.Combine(dir, "receipt.png");
            if (File.Exists(legacyPath))
            {
                File.Delete(legacyPath);
                changed = true;
            }
            if (string.IsNullOrWhiteSpace(sale.ArtifactSha256) &&
                (!string.IsNullOrWhiteSpace(sale.ArtifactFormat) || !string.IsNullOrWhiteSpace(sale.ArtifactSource)))
            {
                sale.ArtifactFormat = null;
                sale.ArtifactSource = null;
                changed = true;
            }
            if (!changed) return;

            WriteJsonAtomic(Path.Combine(dir, PayloadFileName), sale);
            var marker = Path.Combine(dir, "legacy-non-fiscal-removed.txt");
            if (!File.Exists(marker))
                File.WriteAllText(marker, "Removed by exact-only fiscal capture migration.");
            _log?.Invoke($"Удалена устаревшая нефискальная реконструкция: sale={sale.SaleId}");
        }

        private FiscalReceiptCaptureResult CurrentResult(string dir)
        {
            if (TryReadStoredMetadata(dir, out var metadata))
            {
                return new FiscalReceiptCaptureResult
                {
                    Status = FiscalReceiptCaptureStatus.Stored,
                    StoredPath = Path.Combine(dir, metadata!.StoredFileName),
                };
            }

            var status = ReadStatus(dir);
            return new FiscalReceiptCaptureResult
            {
                Status = string.Equals(status?.Status, "rejected", StringComparison.OrdinalIgnoreCase)
                    ? FiscalReceiptCaptureStatus.Rejected
                    : FiscalReceiptCaptureStatus.WaitingForAuthoritativeSource,
                Reason = status?.Reason,
            };
        }

        private int CleanupCompletedArtifactsLocked()
        {
            var removed = 0;
            foreach (var dir in PendingDirectories())
            {
                try
                {
                    if (!TryReadStoredMetadata(dir, out var metadata))
                    {
                        if (ReceiptFinalizationRules.IsKnownUnconfirmedLegacySource(ReadSale(dir).CaptureSource)) continue;
                        var saleDelivery = ReadDeliveryMarker(Path.Combine(dir, DeliveryFileName));
                        var status = ReadStatus(dir);
                        if (saleDelivery == null || status == null ||
                            _utcNow() - status.UpdatedAt < _activeRetention)
                        {
                            continue;
                        }

                        Directory.Delete(dir, recursive: true);
                        removed++;
                        _log?.Invoke(
                            $"Pending без фискального оригинала удалён после окна ожидания: {Path.GetFileName(dir)}");
                        continue;
                    }

                    VerifyStoredArtifact(dir, ReadSale(dir), metadata!);
                    var fiscalDelivery = ReadDeliveryMarker(Path.Combine(dir, FiscalDeliveryFileName));
                    if (fiscalDelivery == null || _utcNow() - fiscalDelivery.DeliveredAt < _completedRetention)
                        continue;
                    Directory.Delete(dir, recursive: true);
                    removed++;
                    _log?.Invoke($"Временная фискальная копия удалена по retention: {Path.GetFileName(dir)}");
                }
                catch (Exception ex)
                {
                    _log?.Invoke($"Не удалось очистить временный фискальный артефакт {Path.GetFileName(dir)}: {ex.Message}");
                }
            }
            return removed;
        }

        private static SaleReport ReadSale(string dir)
        {
            var payloadPath = Path.Combine(dir, PayloadFileName);
            RejectLink(dir);
            RejectLink(payloadPath);
            var sale = JsonSerializer.Deserialize<SaleReport>(File.ReadAllText(payloadPath), EpharmJson.Options)
                       ?? throw new InvalidDataException("sale.json is empty");
            if (string.IsNullOrWhiteSpace(sale.SaleId)) throw new InvalidDataException("saleId is empty");
            return sale;
        }

        private static void EnqueueFiscalMetadata(OfflineOutbox outbox, SaleReport sale)
        {
            if (string.IsNullOrWhiteSpace(sale.ArtifactSha256))
                throw new InvalidDataException("cannot enqueue fiscal metadata without artifactSha256");
            var id = $"fiscal:{sale.SaleId}:{sale.ArtifactSha256[..16]}";
            outbox.Enqueue(id, "fiscal-sale", JsonSerializer.Serialize(sale, EpharmJson.Options));
        }

        private static bool TryReadStoredMetadata(string dir, out StoredFiscalReceiptMetadata? metadata)
        {
            metadata = null;
            var path = Path.Combine(dir, MetadataFileName);
            if (!File.Exists(path)) return false;
            metadata = JsonSerializer.Deserialize<StoredFiscalReceiptMetadata>(File.ReadAllText(path), EpharmJson.Options)
                       ?? throw new InvalidDataException("fiscal-receipt.json is empty");
            if (metadata.SchemaVersion != 1 || string.IsNullOrWhiteSpace(metadata.StoredFileName))
                throw new InvalidDataException("stored fiscal metadata is invalid");
            return true;
        }

        private static void VerifyStoredArtifact(
            string dir,
            SaleReport sale,
            StoredFiscalReceiptMetadata metadata)
        {
            var format = FileFormat(metadata.StoredFileName);
            if ((format != "pdf" && format != "png") ||
                !string.Equals(metadata.StoredFileName, "fiscal-receipt." + format, StringComparison.OrdinalIgnoreCase) ||
                !string.Equals(Path.GetFileName(metadata.StoredFileName), metadata.StoredFileName, StringComparison.Ordinal))
                throw new InvalidDataException("stored fiscal artifact path is invalid");
            if (metadata.Sha256.Length != 64 || !metadata.Sha256.All(Uri.IsHexDigit))
                throw new InvalidDataException("stored fiscal artifact SHA-256 is invalid");
            if (!string.Equals(metadata.Manifest.Sha256?.Trim(), metadata.Sha256, StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException("stored manifest SHA-256 does not match stored metadata");
            if (!string.Equals(metadata.Manifest.PharmacyId?.Trim(), sale.PharmacyId?.Trim(), StringComparison.Ordinal) ||
                metadata.Manifest.SourceDocumentId != sale.SourceDocumentId ||
                metadata.Manifest.TotalAmount != sale.TotalAmount ||
                (!string.IsNullOrWhiteSpace(metadata.Manifest.SaleId) &&
                 !string.Equals(metadata.Manifest.SaleId.Trim(), sale.SaleId, StringComparison.Ordinal)))
            {
                throw new InvalidDataException("stored fiscal metadata no longer matches the sale identity");
            }
            if (string.IsNullOrWhiteSpace(metadata.Manifest.SourceSystem) ||
                string.IsNullOrWhiteSpace(metadata.Manifest.FiscalDocumentNumber) ||
                string.IsNullOrWhiteSpace(metadata.Manifest.FiscalSign) ||
                string.IsNullOrWhiteSpace(metadata.Manifest.CashRegisterRegistrationNumber) ||
                string.IsNullOrWhiteSpace(metadata.Manifest.OfdName))
            {
                throw new InvalidDataException("stored fiscal provenance is incomplete");
            }

            var path = Path.Combine(dir, metadata.StoredFileName);
            if (!File.Exists(path)) throw new InvalidDataException("stored fiscal artifact is missing");
            using (var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read))
            {
                if (!FiscalReceiptInboxSource.HasValidContainer(stream, format))
                    throw new InvalidDataException("stored fiscal artifact container is invalid");
            }
            if (!string.Equals(HashFile(path), metadata.Sha256, StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException("stored fiscal artifact SHA-256 is invalid");
        }

        private bool TryEnqueueFiscalMetadata(OfflineOutbox? outbox, SaleReport sale, bool force = false)
        {
            var dir = Path.Combine(_pendingRoot, SafeId(sale.SaleId));
            if (outbox == null || File.Exists(Path.Combine(dir, FiscalDeliveryFileName)) ||
                (!force && File.Exists(Path.Combine(dir, FiscalQueuedFileName))))
                return false;
            try
            {
                EnqueueFiscalMetadata(outbox, sale);
                WriteJsonAtomic(Path.Combine(dir, FiscalQueuedFileName), new DeliveryMarker
                {
                    SaleId = sale.SaleId,
                    Sha256 = sale.ArtifactSha256,
                    DeliveredAt = _utcNow(),
                });
                return true;
            }
            catch (Exception ex)
            {
                _log?.Invoke($"Фискальные метаданные sale={sale.SaleId} пока не поставлены в outbox: " +
                             ex.GetBaseException().Message);
                return false;
            }
        }

        private bool TryEnqueueSale(OfflineOutbox outbox, SaleReport sale)
        {
            try
            {
                outbox.Enqueue(sale.SaleId, "sale", JsonSerializer.Serialize(sale, EpharmJson.Options));
                return true;
            }
            catch (Exception ex)
            {
                _log?.Invoke($"Продажа sale={sale.SaleId} пока не восстановлена в outbox: " +
                             ex.GetBaseException().Message);
                return false;
            }
        }

        private void CleanupAcceptedHandoff(string dir, StoredFiscalReceiptMetadata metadata)
        {
            var marker = Path.Combine(dir, HandoffCleanedFileName);
            if (File.Exists(marker)) return;
            try
            {
                _source.CleanupAccepted(metadata.Manifest, metadata.SourceManifestFileName);
                WriteJsonAtomic(marker, new DeliveryMarker
                {
                    SaleId = metadata.Manifest.SaleId ?? "",
                    Sha256 = metadata.Sha256,
                    DeliveredAt = _utcNow(),
                });
            }
            catch (Exception ex)
            {
                _log?.Invoke("Принятый handoff фискального чека пока не очищен: " +
                             ex.GetBaseException().Message);
            }
        }

        private static bool SaleContainsFiscalMetadata(
            SaleReport sale,
            StoredFiscalReceiptMetadata metadata)
        {
            var manifest = metadata.Manifest;
            return string.Equals(sale.ArtifactFormat, FileFormat(metadata.StoredFileName), StringComparison.OrdinalIgnoreCase) &&
                   string.Equals(sale.ArtifactSha256, metadata.Sha256, StringComparison.OrdinalIgnoreCase) &&
                   string.Equals(sale.ArtifactSource, manifest.SourceSystem?.Trim(), StringComparison.OrdinalIgnoreCase) &&
                   string.Equals(sale.FiscalId, manifest.FiscalDocumentNumber?.Trim(), StringComparison.Ordinal) &&
                   string.Equals(sale.FiscalSign, manifest.FiscalSign?.Trim(), StringComparison.Ordinal) &&
                   string.Equals(
                       sale.CashRegisterRegistrationNumber,
                       manifest.CashRegisterRegistrationNumber?.Trim(),
                       StringComparison.Ordinal) &&
                   string.Equals(sale.OfdName, manifest.OfdName?.Trim(), StringComparison.Ordinal);
        }

        private static DeliveryMarker? ReadDeliveryMarker(string path)
        {
            if (!File.Exists(path)) return null;
            try
            {
                return JsonSerializer.Deserialize<DeliveryMarker>(File.ReadAllText(path), EpharmJson.Options);
            }
            catch
            {
                return null;
            }
        }

        private void Quarantine(string sourceDir, Exception error)
        {
            var name = Path.GetFileName(sourceDir);
            var target = Path.Combine(_quarantineRoot, $"{_utcNow():yyyyMMddHHmmss}-{name}-{Guid.NewGuid():N}");
            try
            {
                Directory.Move(sourceDir, target);
                File.WriteAllText(Path.Combine(target, "recovery-error.txt"), error.GetBaseException().ToString());
            }
            catch
            {
                // A damaged artifact must not block the cashier or processing of other sales.
            }
            _log?.Invoke($"Повреждённый фискальный артефакт изолирован: {name}: {error.GetBaseException().Message}");
        }

        private void RecoverStagingDirectories()
        {
            var threshold = _utcNow().UtcDateTime.AddHours(-1);
            foreach (var dir in Directory.EnumerateDirectories(_pendingRoot, ".*.tmp-*"))
            {
                try
                {
                    var payloadPath = Path.Combine(dir, PayloadFileName);
                    if (File.Exists(payloadPath))
                    {
                        var sale = JsonSerializer.Deserialize<SaleReport>(File.ReadAllText(payloadPath), EpharmJson.Options)
                                   ?? throw new InvalidDataException("staging sale.json is empty");
                        var finalDir = Path.Combine(_pendingRoot, SafeId(sale.SaleId));
                        if (Directory.Exists(finalDir)) Directory.Delete(dir, true);
                        else Directory.Move(dir, finalDir);
                    }
                    else if (Directory.GetLastWriteTimeUtc(dir) < threshold)
                    {
                        Directory.Delete(dir, true);
                    }
                }
                catch (Exception ex)
                {
                    if (Directory.GetLastWriteTimeUtc(dir) < threshold) Quarantine(dir, ex);
                }
            }
        }

        private void CleanupStaleActiveDrafts()
        {
            var threshold = _utcNow().UtcDateTime - _activeRetention;
            foreach (var dir in Directory.EnumerateDirectories(_activeRoot))
            {
                try
                {
                    if (Directory.GetLastWriteTimeUtc(dir) < threshold) Directory.Delete(dir, true);
                }
                catch { }
            }
        }

        private IEnumerable<string> PendingDirectories() =>
            Directory.EnumerateDirectories(_pendingRoot)
                .Where(path => !Path.GetFileName(path).StartsWith(".", StringComparison.Ordinal));

        private bool WriteStatusIfChanged(string dir, string status, string? reason)
        {
            var current = ReadStatus(dir);
            if (string.Equals(current?.Status, status, StringComparison.OrdinalIgnoreCase) &&
                string.Equals(current?.Reason, reason, StringComparison.Ordinal))
            {
                return false;
            }

            WriteJsonAtomic(
                Path.Combine(dir, StatusFileName),
                new FiscalCaptureStatusFile { Status = status, Reason = reason, UpdatedAt = _utcNow() });
            return true;
        }

        private static FiscalCaptureStatusFile? ReadStatus(string dir)
        {
            var path = Path.Combine(dir, StatusFileName);
            if (!File.Exists(path)) return null;
            try
            {
                return JsonSerializer.Deserialize<FiscalCaptureStatusFile>(File.ReadAllText(path), EpharmJson.Options);
            }
            catch
            {
                return null;
            }
        }

        private static void CopyDurably(string sourcePath, string targetPath)
        {
            using var source = new FileStream(sourcePath, FileMode.Open, FileAccess.Read, FileShare.Read);
            using var target = new FileStream(targetPath, FileMode.CreateNew, FileAccess.Write, FileShare.None);
            source.CopyTo(target);
            target.Flush(flushToDisk: true);
        }

        private void PreserveUnconfirmedPending(string sourceDir, string safeId)
        {
            RejectLink(sourceDir);
            Directory.CreateDirectory(_legacyUnconfirmedRoot);
            RejectLink(_legacyUnconfirmedRoot);
            var archiveDir = Path.Combine(_legacyUnconfirmedRoot, safeId);
            if (Directory.Exists(archiveDir))
            {
                VerifyPreservedPending(archiveDir, sourceDir);
                return;
            }

            var staging = Path.Combine(_legacyUnconfirmedRoot, $".{safeId}.tmp-{Guid.NewGuid():N}");
            Directory.CreateDirectory(staging);
            try
            {
                var hashes = new Dictionary<string, string>(StringComparer.Ordinal);
                foreach (var path in Directory.EnumerateFileSystemEntries(sourceDir))
                {
                    RejectLink(path);
                    if (Directory.Exists(path)) throw new InvalidDataException("Unexpected directory in preserved receipt evidence.");
                    var name = Path.GetFileName(path);
                    if (name == PreservedHashesFileName) throw new InvalidDataException("Reserved archive manifest already exists.");
                    var copied = Path.Combine(staging, name);
                    CopyDurably(path, copied);
                    var hash = HashFile(path);
                    if (hash != HashFile(copied)) throw new InvalidDataException("Receipt evidence changed during preservation.");
                    hashes.Add(name, hash);
                }
                WriteJsonAtomic(Path.Combine(staging, PreservedHashesFileName), hashes, durable: true);
                VerifyPreservedPending(staging, sourceDir);
                Directory.Move(staging, archiveDir);
            }
            catch
            {
                DeleteDirectoryQuietly(staging);
                throw;
            }
        }

        private static void VerifyPreservedPending(string archiveDir, string sourceDir)
        {
            RejectLink(archiveDir);
            var manifestPath = Path.Combine(archiveDir, PreservedHashesFileName);
            RejectLink(manifestPath);
            var hashes = JsonSerializer.Deserialize<Dictionary<string, string>>(File.ReadAllText(manifestPath))
                         ?? throw new InvalidDataException("Preserved receipt manifest is missing.");
            if (!hashes.ContainsKey(PayloadFileName) ||
                Directory.EnumerateFileSystemEntries(archiveDir).Count() != hashes.Count + 1)
                throw new InvalidDataException("Preserved receipt archive is incomplete.");
            foreach (var entry in hashes)
            {
                if (string.IsNullOrWhiteSpace(entry.Key) || entry.Key != Path.GetFileName(entry.Key) ||
                    entry.Key is "." or ".." || entry.Key.Contains('\\') || entry.Key.Any(char.IsControl))
                    throw new InvalidDataException("Preserved receipt archive path is invalid.");
                var path = Path.Combine(archiveDir, entry.Key);
                RejectLink(path);
                if (Directory.Exists(path) || !string.Equals(HashFile(path), entry.Value, StringComparison.Ordinal))
                    throw new InvalidDataException("Preserved receipt archive hash mismatch.");
            }
            RejectLink(Path.Combine(sourceDir, PayloadFileName));
            if (!string.Equals(HashFile(Path.Combine(sourceDir, PayloadFileName)), hashes[PayloadFileName], StringComparison.Ordinal))
                throw new InvalidDataException("Preserved receipt archive belongs to a different payload.");
        }

        private static void RejectLink(string path)
        {
            if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
                throw new InvalidDataException("Linked receipt evidence paths are not allowed.");
        }

        private static string HashFile(string path)
        {
            using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
            return Convert.ToHexString(SHA256.HashData(stream)).ToLowerInvariant();
        }

        private static string FileFormat(string fileName) =>
            Path.GetExtension(fileName).TrimStart('.').ToLowerInvariant();

        private static void WriteJsonAtomic<T>(string targetPath, T value, bool durable = false)
        {
            var tempPath = targetPath + ".tmp-" + Guid.NewGuid().ToString("N");
            try
            {
                using (var stream = new FileStream(tempPath, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                {
                    JsonSerializer.Serialize(stream, value, EpharmJson.Options);
                    stream.Flush(flushToDisk: durable);
                }
                File.Move(tempPath, targetPath, overwrite: true);
            }
            finally
            {
                try { if (File.Exists(tempPath)) File.Delete(tempPath); }
                catch { }
            }
        }

        private static string SafeId(string id)
        {
            if (string.IsNullOrWhiteSpace(id)) throw new ArgumentException("saleId is empty", nameof(id));
            var safe = new string(id.Select(ch => char.IsLetterOrDigit(ch) || ch is '-' or '_' ? ch : '_').ToArray());
            return safe.Length <= 64 ? safe : safe[..64];
        }

        private static void DeleteDirectoryQuietly(string path)
        {
            try { if (Directory.Exists(path)) Directory.Delete(path, recursive: true); }
            catch { }
        }

        private sealed class FiscalCaptureStatusFile
        {
            public string Status { get; set; } = "";
            public string? Reason { get; set; }
            public DateTimeOffset UpdatedAt { get; set; }
        }

        private sealed class DeliveryMarker
        {
            public string SaleId { get; set; } = "";
            public string? Sha256 { get; set; }
            public DateTimeOffset DeliveredAt { get; set; }
        }
    }
}
