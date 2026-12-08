using System;
using System.Collections.Generic;
using System.Data;
using System.Globalization;
using System.IO;
using System.Linq;

namespace CustomerDisplay.Services;

internal sealed record StandardNReceiptHeader(long Id, long SessionId, int Type, int Status,
    long? LinkId, bool HasLinkColumn, decimal SignedTotal, string? Device, long? FiscalNumber,
    long? FiscalShift, DateTimeOffset? OpenedAt)
{
    public long? ParentDocumentId { get; init; }
    public DateTimeOffset? PostedAt { get; init; }
    public DateTimeOffset? CommittedAt { get; init; }
}
internal sealed record StandardNReceiptSessionRow(long SessionId, string UserId, long? WorkstationId,
    string? WorkstationName, string? Program)
{
    public DateTimeOffset? HeartbeatAt { get; init; }
    public DateTimeOffset? DatabaseNow { get; init; }
    public DateTimeOffset? SessionStartedAt { get; init; }
}

/// <summary>Strict, shared projection of the actual Firebird query rows; never selects a newest cart.</summary>
internal static class StandardNReceiptProjection
{
    public const int MaxDocuments = 500;
    public const int MaxLines = 5000;
    public const string ActiveDocumentsSql = @"select first 501 * from DOCS
        where STATUS=0 and DOC_TYPE=3 and AUDIT_ID=@sessionId order by ID";
    public const string LinkedDocumentsSql = @"select first 501 * from DOCS
        where ID=@rootId or LINK_ID=@rootId order by ID";
    public const string SingleDocumentSql = "select first 2 * from DOCS where ID=@rootId";

    public static StandardNReceiptSessionRow Session(IDataRecord row) => new(
        RequiredLong(row, "SESSION_ID"), Text(row, "USER_ID") ?? "", OptionalLong(row, "WS_ID"),
        Text(row, "COMPNAME"), Text(row, "PROG")) {
            HeartbeatAt = Timestamp(Value(row, "HEARTBEATS")), DatabaseNow = Timestamp(Value(row, "DB_NOW")),
            SessionStartedAt = Timestamp(Value(row, "STARTDT")),
        };

    public static StandardNReceiptSessionRow? ExactLocalSession(string machine, IReadOnlyList<StandardNReceiptSessionRow> rows,
        bool requireHeartbeat = false, TimeSpan? cashierProcessAge = null)
    {
        var exact = ExactLocalCandidates(machine, rows, requireHeartbeat, cashierProcessAge);
        return exact.Length == 1 && Usable(exact[0]) ? exact[0] : null;
    }

    /// <summary>
    /// Several unclosed cashier sessions of this workstation that all started after the running cashier program: a
    /// cashier switch inside the program leaves the earlier one open (Туркестан 10, 08.12.2026: four hours without a
    /// receipt). Never the newest one (a senior's login to confirm something is a session too): only the session that
    /// owns the open cart (DOCS STATUS=0, DOC_TYPE=3, AUDIT_ID), or, between carts, the session of the receipt this
    /// program last followed while that session is still open. Anything else stays ambiguous.
    /// </summary>
    public static StandardNReceiptSessionRow? SessionOwningTheCart(IReadOnlyList<StandardNReceiptSessionRow> candidates,
        IReadOnlyDictionary<long, int> openCartsBySession, long? lastFollowedSession)
    {
        if (candidates.Count < 2 || candidates.Count > MaxCandidateSessions) return null;
        var withCart = candidates.Where(row => openCartsBySession.TryGetValue(row.SessionId, out var carts) && carts > 0).ToArray();
        if (withCart.Length == 1) return Usable(withCart[0]) ? withCart[0] : null;
        if (withCart.Length > 1) return null;
        var followed = candidates.Where(row => lastFollowedSession is > 0 && row.SessionId == lastFollowedSession).ToArray();
        return followed.Length == 1 && Usable(followed[0]) ? followed[0] : null;
    }

    public const int MaxCandidateSessions = 10;

    private static bool Usable(StandardNReceiptSessionRow row) => row.SessionId > 0 && !string.IsNullOrWhiteSpace(row.UserId);

    public static string OpenCartsSql(int sessions)
    {
        if (sessions is < 1 or > MaxCandidateSessions) throw new InvalidDataException("Cashier session bound exceeded.");
        return "select AUDIT_ID, count(*) from DOCS where STATUS=0 and DOC_TYPE=3 and AUDIT_ID in (" +
            string.Join(",", Enumerable.Range(0, sessions).Select(index => "@session" + index)) + ") group by AUDIT_ID";
    }

    public static StandardNReceiptSessionRow[] ExactLocalCandidates(string machine, IReadOnlyList<StandardNReceiptSessionRow> rows,
        bool requireHeartbeat = false, TimeSpan? cashierProcessAge = null)
    {
        if (rows.Count > 100) throw new InvalidDataException("Cashier session observation bound exceeded.");
        var canonical = StaffSessionResolver.CanonicalComputer(machine);
        if (canonical.Length == 0) return [];
        var exact = rows.Where(row => StaffSessionResolver.CanonicalComputer(row.WorkstationName) == canonical &&
            row.Program is { } program && (program.Contains("zkassa", StringComparison.OrdinalIgnoreCase) ||
                program.Contains("kassir", StringComparison.OrdinalIgnoreCase)) &&
            (!requireHeartbeat || row.HeartbeatAt is { } heartbeat && row.DatabaseNow is { } now &&
                now >= heartbeat && now - heartbeat < TimeSpan.FromMinutes(5))).ToArray();
        if (exact.Length > 1 && cashierProcessAge is { } age && age >= TimeSpan.Zero)
        {
            // Standard-N refreshes HEARTBEATS of every unclosed session of a workstation and a power-off never
            // closes one, so earlier sessions look alive (INK-161). A session that started before the running
            // cashier process cannot hold its receipt. Ages on the database clock, not wall clocks; rows without
            // both database times are never discarded.
            exact = exact.Where(row => !(row.DatabaseNow is { } now && row.SessionStartedAt is { } started &&
                now - started > age + StaffSessionResolver.OrphanMargin)).ToArray();
        }
        return exact;
    }

    public static string CurrentSessionSql(bool heartbeatTimestamp, bool startedAtTimestamp = false) =>
        "select first 101 s.ID as SESSION_ID,s.USER_ID,s.WS_ID,s.PROG,w.COMPNAME" +
        (startedAtTimestamp ? ",s.STARTDT" : "") +
        (heartbeatTimestamp ? ",s.HEARTBEATS,cast(CURRENT_TIMESTAMP as timestamp) as DB_NOW" : "") +
        @" from SESSIONS s join WORKSTATIONS w on w.ID=s.WS_ID
            where s.ENDDT is null and upper(w.COMPNAME) containing @machine
              and (s.PROG containing 'zkassa' or s.PROG containing 'kassir')" +
        (heartbeatTimestamp ? @" and s.HEARTBEATS is not null
              and s.HEARTBEATS>DATEADD(-5 MINUTE TO cast(CURRENT_TIMESTAMP as timestamp))
              and s.HEARTBEATS<=cast(CURRENT_TIMESTAMP as timestamp)" : "") + " order by s.ID";

    public static string ActiveLinesSql(int documents)
    {
        if (documents is < 1 or > MaxDocuments) throw new InvalidDataException("Receipt document bound exceeded.");
        return "select first 5001 l.* from DOC_DETAIL_ACTIVE l join DOCS d on d.ID=l.DOC_ID " +
               "where d.AUDIT_ID=@sessionId and d.DOC_TYPE=3 and d.STATUS=0 and l.DOC_ID in (" +
               string.Join(",", Enumerable.Range(0, documents).Select(index => "@doc" + index)) + ") order by l.DOC_ID,l.ID";
    }

    public static string PostedLinesSql(int documents, bool humanQuantityAvailable = false, int documentType = 3)
    {
        if (documents is < 1 or > MaxDocuments) throw new InvalidDataException("Receipt document bound exceeded.");
        if (documentType is not (3 or 9)) throw new InvalidDataException("Unsupported native cash document type.");
        // Proven Standard-N lifecycle: posted rows move to DOC_DETAIL; ACTIVE is empty after posting.
        // Read only monetary/product columns, never patient/doctor FIO references from this table.
        return "select first 5001 l.ID,l.DOC_ID,l.PART_ID,l.PRICE,l.QUANT,l.SUMMA,l.DISCOUNT" +
               (humanQuantityAvailable ? ",l.HUMAN_QUANT " : " ") +
               "from DOC_DETAIL l join DOCS d on d.ID=l.DOC_ID where d.AUDIT_ID=@sessionId " +
               "and d.DOC_TYPE=" + documentType.ToString(CultureInfo.InvariantCulture) + " and d.STATUS=1 and l.DOC_ID in (" +
               string.Join(",", Enumerable.Range(0, documents).Select(index => "@doc" + index)) + ") order by l.DOC_ID,l.ID";
    }

    public static StandardNReceiptHeader Header(IDataRecord row) => new(
        RequiredLong(row, "ID"), RequiredLong(row, "AUDIT_ID"), checked((int)RequiredLong(row, "DOC_TYPE")),
        checked((int)RequiredLong(row, "STATUS")), OptionalLong(row, "LINK_ID"), Has(row, "LINK_ID"),
        RequiredDecimal(row, "SUMMA"), Text(row, "DEVICE_NUM"), OptionalLong(row, "VNUM"),
        OptionalLong(row, "VSHIFT"), Timestamp(Value(row, "INSERTDT"))) {
            ParentDocumentId = OptionalLong(row, "PARENT_ID"), PostedAt = Timestamp(Value(row, "POSTDT")),
            CommittedAt = Timestamp(Value(row, "COMMITDATE")),
        };

    public static StandardNReceiptLine Line(IDataRecord row)
    {
        var id = RequiredLong(row, "ID");
        var document = RequiredLong(row, "DOC_ID");
        var part = checked((int)RequiredLong(row, "PART_ID"));
        var signedQty = RequiredDecimal(row, "QUANT");
        var signedPrice = RequiredDecimal(row, "PRICE");
        var price = Math.Abs(signedPrice);
        var signedAmount = RequiredDecimal(row, "SUMMA");
        var humanQuantity = Value(row, "HUMAN_QUANT") is string human ? human.Trim() : null;
        if (id <= 0 || document <= 0 || part <= 0 || signedQty == 0)
            throw new InvalidDataException("Receipt detail has an invalid physical identity or quantity.");
        var qty = Math.Abs(signedQty);
        var amount = Math.Abs(signedAmount);
        var gross = price * qty;
        var discount = gross > 0 && amount < gross
            ? Math.Round((gross - amount) / gross * 100m, 2, MidpointRounding.AwayFromZero) : 0m;
        return new(id, part, ProductBarcode(Text(row, "BCODE_IZG"), Text(row, "ORIG_BCODE_IZG"),
            Text(row, "BARCODE1"), Text(row, "BARCODE")), Text(row, "SNAME") ?? "", price, qty, discount)
        {
            SourceDocumentId = document, SourceTotal = amount,
            SignedQuantity = signedQty, SignedAmount = signedAmount, SignedPrice = signedPrice,
            HumanQuantity = humanQuantity, UnitSemantics = StandardNQuantityUnits.Classify(signedQty, humanQuantity),
        };
    }

    public static (long Root, bool Linked)? CurrentGroup(long sessionId, IReadOnlyList<StandardNReceiptHeader> active)
    {
        if (active.Count == 0) return null;
        if (active.Count > MaxDocuments || active.Select(row => row.Id).Distinct().Count() != active.Count ||
            active.Any(row => row.Id <= 0 || row.Type != 3 || row.Status != 0 || row.SessionId != sessionId))
            throw new InvalidDataException("Active receipt membership is invalid or exceeds its bound.");
        var groups = active.Select(row => (Root: row.LinkId is > 0 ? row.LinkId.Value : row.Id,
            Linked: row.HasLinkColumn && row.LinkId is > 0)).Distinct().ToArray();
        if (groups.Length != 1) throw new InvalidDataException("More than one current receipt group is open.");
        return groups[0];
    }

    public static StandardNReceiptSnapshot Current(long sessionId, string workstation, StandardNActivePharmacist pharmacist,
        IReadOnlyList<StandardNReceiptHeader> active, IReadOnlyList<StandardNReceiptHeader> members,
        IReadOnlyList<StandardNReceiptLine> lines)
    {
        var key = CurrentGroup(sessionId, active) ?? throw new InvalidDataException("No current receipt group.");
        ValidateMembers(sessionId, key.Root, key.Linked, members);
        if (!active.Select(row => row.Id).OrderBy(id => id).SequenceEqual(
                members.Where(row => row.Status == 0).Select(row => row.Id).OrderBy(id => id)) ||
            members.Any(row => row.Status is not (0 or 1)))
            throw new InvalidDataException("Receipt membership changed or contains suspended/unknown documents.");
        var ids = members.Select(row => row.Id).ToHashSet();
        if (lines.Count > MaxLines || lines.Any(line => !line.SourceDocumentId.HasValue || !ids.Contains(line.SourceDocumentId.Value)) ||
            lines.Select(line => (line.SourceDocumentId, line.LineId)).Distinct().Count() != lines.Count)
            throw new InvalidDataException("Receipt detail membership is invalid or exceeds its bound.");
        foreach (var header in members)
        {
            var physicalLines = lines.Where(line => line.SourceDocumentId == header.Id).ToArray();
            if (physicalLines.Sum(line => line.SourceTotal ?? line.Price * line.Qty) != Math.Abs(header.SignedTotal))
                throw new InvalidDataException("Active receipt header and details do not agree.");
        }
        var documents = members.Select(header => Document(header,
            lines.Where(line => line.SourceDocumentId == header.Id).ToArray()) with { FinalDetailsRead = header.Status == 1 }).ToArray();
        return new(key.Root, sessionId, workstation, members.Single(row => row.Id == key.Root).OpenedAt, pharmacist, lines)
        { LinkId = key.Linked ? key.Root : null, Documents = documents };
    }

    public static void ValidateMembers(long sessionId, long root, bool linked, IReadOnlyList<StandardNReceiptHeader> members)
    {
        if (members.Count is < 1 or > MaxDocuments || members.Select(row => row.Id).Distinct().Count() != members.Count ||
            members.Any(row => row.Id <= 0 || row.Type != 3 || row.SessionId != sessionId ||
                (linked ? row.LinkId != root : row.Id != root || row.LinkId is > 0)) ||
            members.Count(row => row.Id == root) != 1)
            throw new InvalidDataException("Receipt root or exact local physical membership is not proven.");
    }

    public static StandardNReceiptDocument Document(StandardNReceiptHeader header, IReadOnlyList<StandardNReceiptLine> lines) =>
        new(header.Id, header.SessionId, header.LinkId, header.Status, header.SignedTotal,
            header.Device, header.FiscalNumber, header.FiscalShift, lines) {
                DocumentType = header.Type, ParentDocumentId = header.ParentDocumentId,
                PostedAt = header.PostedAt, CommittedAt = header.CommittedAt,
            };

    public static bool IsPostedPhysicalSale(StandardNReceiptDocument document) =>
        document.DocumentType == 3 && document.FinalDetailsRead && document.DocumentId > 0 && document.SessionId > 0 && document.Status == 1 && document.SignedTotal <= 0 &&
        !string.IsNullOrWhiteSpace(document.DeviceNumber) && document.FiscalNumber is > 0 && document.FiscalShift is > 0 &&
        document.Lines.Count is > 0 and <= MaxLines &&
        document.Lines.Select(line => line.LineId).Distinct().Count() == document.Lines.Count &&
        document.Lines.All(line => line.SourceDocumentId == document.DocumentId && line.LineId > 0 && line.PartId > 0 &&
            line.Qty > 0 && line.SignedPrice is >= 0 && line.Price == line.SignedPrice && line.SignedQuantity is < 0 && line.SignedAmount is <= 0 &&
            line.SourceTotal.HasValue && line.SourceTotal == Math.Abs(line.SignedAmount.Value) &&
            line.Qty == Math.Abs(line.SignedQuantity.Value)) &&
        document.Lines.Sum(line => line.SourceTotal!.Value) == Math.Abs(document.SignedTotal);

    public static bool IsPostedPhysicalRefund(StandardNReceiptDocument document) =>
        document.DocumentType == 9 && document.FinalDetailsRead && document.DocumentId > 0 && document.SessionId > 0 &&
        document.Status == 1 && document.SignedTotal > 0 && !string.IsNullOrWhiteSpace(document.DeviceNumber) &&
        document.FiscalNumber is > 0 && document.FiscalShift is > 0 && document.Lines.Count is > 0 and <= MaxLines &&
        document.Lines.Select(line => line.LineId).Distinct().Count() == document.Lines.Count &&
        document.Lines.All(line => line.SourceDocumentId == document.DocumentId && line.LineId > 0 && line.PartId > 0 &&
            line.Qty > 0 && line.SignedQuantity == line.Qty && line.SignedPrice is >= 0 && line.Price == line.SignedPrice &&
            line.SignedAmount is >= 0 && line.SourceTotal == line.SignedAmount) &&
        document.Lines.Sum(line => line.SourceTotal!.Value) == document.SignedTotal;

    public static bool HasPostedFiscalHeader(StandardNReceiptDocument document) => document.Status == 1 &&
        document.SignedTotal <= 0 && !string.IsNullOrWhiteSpace(document.DeviceNumber) &&
        document.FiscalNumber is > 0 && document.FiscalShift is > 0;

    public static bool IsPostedEmptyDocument(StandardNReceiptDocument document) => document.FinalDetailsRead &&
        document.DocumentId > 0 && document.SessionId > 0 && document.Status == 1 && document.SignedTotal == 0 &&
        !string.IsNullOrWhiteSpace(document.DeviceNumber) && document.FiscalNumber is > 0 && document.FiscalShift is > 0 &&
        document.Lines.Count == 0;

    public static bool IsResolvedPhysicalDocument(StandardNObservedReceiptGroup group, StandardNReceiptDocument document) =>
        FitsWholeKzt(document) && (group.QueuedDocumentIds.Contains(document.DocumentId) && IsPostedPhysicalSale(document) ||
        group.ResolvedEmptyDocumentIds.Contains(document.DocumentId) && IsPostedEmptyDocument(document) ||
        group.InitiallyPostedDocumentIds.Contains(document.DocumentId) && !group.ObservedActiveDocumentIds.Contains(document.DocumentId) &&
        (IsPostedPhysicalSale(document) || IsPostedEmptyDocument(document)));

    /// <summary>
    /// The sales wire carries whole KZT. A part of a package costs tiyn (590.34 for 3 of 10 tablets), so a proven amount
    /// is reported rounded; the exact signed amounts stay in the reward evidence. Until 02.12.2026 such a receipt was
    /// never sent at all: 2 094 of the 3 839 receipts the network lost on 01.12.2026.
    /// </summary>
    public static long WholeKzt(decimal value) => (long)Math.Round(value, 0, MidpointRounding.AwayFromZero);

    /// <summary>Only the range is checked: an amount outside it must never reach the cast in <see cref="WholeKzt"/>.</summary>
    public static bool FitsWholeKzt(StandardNReceiptDocument document)
    {
        static bool Fits(decimal value) => value >= 0 && value <= long.MaxValue;
        return Fits(Math.Abs(document.SignedTotal)) && document.Lines.All(line =>
            Fits(line.Price) && line.SourceTotal.HasValue && Fits(line.SourceTotal.Value));
    }

    internal static string? ProductBarcode(params string?[] values)
    {
        foreach (var raw in values)
        {
            var value = raw?.Trim();
            if (value?.Length is 8 or 12 or 13 or 14 && value.All(ch => ch is >= '0' and <= '9')) return value;
        }
        return values.Select(value => value?.Trim()).FirstOrDefault(value => !string.IsNullOrWhiteSpace(value));
    }

    private static bool Has(IDataRecord row, string column) =>
        Enumerable.Range(0, row.FieldCount).Any(index => string.Equals(row.GetName(index), column, StringComparison.OrdinalIgnoreCase));
    private static object? Value(IDataRecord row, string column) =>
        Has(row, column) && !row.IsDBNull(row.GetOrdinal(column)) ? row[column] : null;
    private static string? Text(IDataRecord row, string column) => Value(row, column)?.ToString()?.Trim();
    private static long? OptionalLong(IDataRecord row, string column) => Value(row, column) is { } value
        ? Convert.ToInt64(value, CultureInfo.InvariantCulture) : null;
    private static long RequiredLong(IDataRecord row, string column) => OptionalLong(row, column)
        ?? throw new InvalidDataException("Required receipt column is unavailable: " + column);
    private static decimal RequiredDecimal(IDataRecord row, string column) => Value(row, column) is { } value
        ? Convert.ToDecimal(value, CultureInfo.InvariantCulture) : throw new InvalidDataException("Required receipt column is unavailable: " + column);
    private static DateTimeOffset? Timestamp(object? value) => value switch
    {
        DateTimeOffset timestamp => timestamp,
        DateTime date => new DateTimeOffset(date),
        _ => null,
    };
}
