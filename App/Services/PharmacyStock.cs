using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using CustomerDisplay.Models.Posm;

namespace CustomerDisplay.Services;

/// <summary>One stock lot (partiya) of the pharmacy's own Standard-N base, as the till reads it.</summary>
public sealed record StockLot(string? WareId, string? ManufacturerBarcodes, double Quantity);

public enum StockVerdict { InStock, OutOfStock, Unknown }

public readonly record struct StockAnswer(StockVerdict Verdict, decimal Quantity, string Basis);

/// <summary>
/// The pharmacy's stock at one moment (owner, 05.12.2026: offers only for products in stock in this pharmacy).
/// A product's stock is the sum of all its lots by Standard-N WARE_ID, negative lots included: Standard-N leaves minus
/// lots after a repricing, and the till sells «plus lots minus minus lots» (Депрес case, 04.11.2026). Only lots with a
/// non-zero quantity are read, so a product the pharmacy has no lots of simply has zero stock.
/// </summary>
public sealed class PharmacyStockSnapshot
{
    /// <summary>Standard-N keeps quantities as doubles; sums of sold lots leave noise like -1e-15.</summary>
    public const double Epsilon = 0.001;

    private readonly Dictionary<string, double> _byWare;
    private readonly Dictionary<string, HashSet<string>> _waresByBarcode;

    public DateTimeOffset ReadAt { get; }
    public int Lots { get; }
    public int Products => _byWare.Count(entry => entry.Value > Epsilon);

    private PharmacyStockSnapshot(DateTimeOffset readAt, int lots, Dictionary<string, double> byWare,
        Dictionary<string, HashSet<string>> waresByBarcode)
    {
        ReadAt = readAt;
        Lots = lots;
        _byWare = byWare;
        _waresByBarcode = waresByBarcode;
    }

    public static PharmacyStockSnapshot Build(IEnumerable<StockLot> lots, DateTimeOffset readAt)
    {
        var byWare = new Dictionary<string, double>(StringComparer.Ordinal);
        var byBarcode = new Dictionary<string, HashSet<string>>(StringComparer.Ordinal);
        var count = 0;
        foreach (var lot in lots)
        {
            count++;
            var ware = NormalizeWare(lot.WareId);
            if (ware == null || double.IsNaN(lot.Quantity) || double.IsInfinity(lot.Quantity)) continue;
            byWare[ware] = byWare.TryGetValue(ware, out var sum) ? sum + lot.Quantity : lot.Quantity;
            foreach (var code in SplitBarcodes(lot.ManufacturerBarcodes))
            {
                if (!byBarcode.TryGetValue(code, out var wares)) byBarcode[code] = wares = new(StringComparer.Ordinal);
                wares.Add(ware);
            }
        }
        return new PharmacyStockSnapshot(readAt, count, byWare, byBarcode);
    }

    /// <summary>
    /// By WARE_ID when the server sent them (decisive: no lots means no stock). Without ids, by the manufacturer
    /// barcode; a barcode no lot carries cannot tell «not stocked» from «another barcode», so it stays unknown.
    /// </summary>
    public StockAnswer Find(IEnumerable<string>? wareIds, IEnumerable<string>? barcodes)
    {
        var wares = (wareIds ?? Array.Empty<string>()).Select(NormalizeWare).OfType<string>().Distinct().ToList();
        if (wares.Count > 0) return Answer(wares, "ware");
        var byCode = (barcodes ?? Array.Empty<string>())
            .Select(code => code?.Trim()).Where(code => !string.IsNullOrEmpty(code))
            .SelectMany(code => _waresByBarcode.TryGetValue(code!, out var found) ? found : Enumerable.Empty<string>())
            .Distinct().ToList();
        return byCode.Count > 0 ? Answer(byCode, "barcode") : new StockAnswer(StockVerdict.Unknown, 0, "no-match");
    }

    private StockAnswer Answer(IReadOnlyCollection<string> wares, string basis)
    {
        var sum = wares.Sum(ware => _byWare.TryGetValue(ware, out var quantity) ? quantity : 0);
        var quantity = sum > Epsilon ? (decimal)Math.Round(sum, 3) : 0m;
        return new StockAnswer(sum > Epsilon ? StockVerdict.InStock : StockVerdict.OutOfStock, quantity, basis);
    }

    private static string? NormalizeWare(string? value)
    {
        var text = value?.Trim();
        return string.IsNullOrEmpty(text) ? null : text.ToUpperInvariant();
    }

    /// <summary>Standard-N keeps several manufacturer barcodes in one field joined by «_».</summary>
    internal static IEnumerable<string> SplitBarcodes(string? value) =>
        (value ?? "").Split(new[] { '_', ';', ',', ' ' }, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Where(code => code.Length >= 8 && code.All(char.IsDigit));
}

/// <summary>Hides offers out of stock and puts the pharmacy's own stock on the ones that stay.</summary>
public static class PharmacyStockFilter
{
    public const string Source = "standard-n-till";

    public sealed record Result(List<Recommendation> Shown, List<(Recommendation Offer, StockAnswer Answer)> Hidden,
        int Unknown);

    public static Result Apply(IEnumerable<Recommendation> offers, PharmacyStockSnapshot? stock)
    {
        var list = offers.Where(offer => offer != null).ToList();
        if (stock == null) return new Result(list, new(), list.Count);
        var shown = new List<Recommendation>();
        var hidden = new List<(Recommendation, StockAnswer)>();
        var unknown = 0;
        foreach (var offer in list)
        {
            var barcodes = (offer.RecommendBarcodes ?? new List<string>()).Append(offer.RecommendBarcode ?? "");
            var answer = stock.Find(offer.RecommendWareIds, barcodes);
            switch (answer.Verdict)
            {
                case StockVerdict.OutOfStock:
                    hidden.Add((offer, answer));
                    break;
                case StockVerdict.InStock:
                    offer.Balance = new ProductBalance
                    {
                        PharmacyAvailableQty = answer.Quantity,
                        ObservedAt = stock.ReadAt,
                        Source = Source,
                        Status = "confirmed",
                    };
                    shown.Add(offer);
                    break;
                default:
                    unknown++;
                    shown.Add(offer);
                    break;
            }
        }
        return new Result(shown, hidden, unknown);
    }
}

/// <summary>
/// The till's copy of its pharmacy stock: read once a minute in the background and before an offer when the copy is
/// older than <see cref="MaxAge"/>. One read at a time; a failed read never blocks a sale (offers then show as before).
/// </summary>
public sealed class PharmacyStockCache
{
    public static readonly TimeSpan RefreshEvery = TimeSpan.FromSeconds(60);
    public static readonly TimeSpan MaxAge = TimeSpan.FromSeconds(150);

    private readonly Func<IReadOnlyList<StockLot>> _read;
    private readonly Func<DateTimeOffset> _now;
    private readonly Action<string> _log;
    private readonly SemaphoreSlim _gate = new(1, 1);
    private PharmacyStockSnapshot? _snapshot;
    private DateTimeOffset _lastFailureLog = DateTimeOffset.MinValue;

    public PharmacyStockCache(Func<IReadOnlyList<StockLot>> read, Action<string> log, Func<DateTimeOffset>? now = null)
    {
        _read = read;
        _log = log;
        _now = now ?? (() => DateTimeOffset.UtcNow);
    }

    public PharmacyStockSnapshot? Current => _snapshot;
    public bool LastReadOk { get; private set; }
    public string? LastError { get; private set; }
    public long LastReadMs { get; private set; }
    public int Reads { get; private set; }
    public int Failures { get; private set; }

    /// <summary>A copy no older than <see cref="MaxAge"/>, reading the base when needed; null when it cannot be read.</summary>
    public async Task<PharmacyStockSnapshot?> GetAsync(CancellationToken token = default)
    {
        if (Fresh(_snapshot, MaxAge)) return _snapshot;
        await RefreshAsync(MaxAge, token).ConfigureAwait(false);
        return Fresh(_snapshot, MaxAge) ? _snapshot : null;
    }

    /// <summary>Background refresh: reads when the copy is older than <see cref="RefreshEvery"/>.</summary>
    public Task RefreshIfDueAsync(CancellationToken token = default) => RefreshAsync(RefreshEvery, token);

    private async Task RefreshAsync(TimeSpan olderThan, CancellationToken token)
    {
        await _gate.WaitAsync(token).ConfigureAwait(false);
        try
        {
            if (Fresh(_snapshot, olderThan)) return;
            var started = _now();
            var watch = System.Diagnostics.Stopwatch.StartNew();
            try
            {
                var lots = await Task.Run(_read, token).ConfigureAwait(false);
                _snapshot = PharmacyStockSnapshot.Build(lots, started);
                LastReadMs = watch.ElapsedMilliseconds;
                Reads++;
                if (!LastReadOk)
                    _log($"Остатки Стандарт-Н: прочитано {_snapshot.Lots} партий, товаров в наличии {_snapshot.Products}, {LastReadMs} мс");
                LastReadOk = true;
                LastError = null;
            }
            catch (Exception error) when (error is not OperationCanceledException)
            {
                Failures++;
                LastReadOk = false;
                LastError = error.GetBaseException().Message;
                if (_now() - _lastFailureLog > TimeSpan.FromMinutes(10))
                {
                    _lastFailureLog = _now();
                    _log("Остатки Стандарт-Н не прочитаны, подсказки показываются без проверки остатка: " + LastError);
                }
            }
        }
        finally
        {
            _gate.Release();
        }
    }

    private bool Fresh(PharmacyStockSnapshot? snapshot, TimeSpan age) =>
        snapshot != null && _now() - snapshot.ReadAt < age && _now() >= snapshot.ReadAt - TimeSpan.FromMinutes(1);

    public string Describe()
    {
        var snapshot = _snapshot;
        var copy = snapshot == null
            ? "копии нет"
            : $"копия {snapshot.ReadAt.ToLocalTime():dd.MM HH:mm:ss}, партий {snapshot.Lots}, товаров в наличии {snapshot.Products}";
        return $"{(LastReadOk ? "читаются" : "не читаются")}; {copy}; чтение {LastReadMs} мс; чтений {Reads}, сбоев {Failures}" +
            (LastError == null ? "" : "; ошибка: " + LastError);
    }
}
