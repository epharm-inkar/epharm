using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Threading;
using CustomerDisplay.Models.Posm;
using CustomerDisplay.Services;

namespace CustomerDisplay;

/// <summary>
/// Offers only for products in stock in this pharmacy (owner, 05.12.2026). The till keeps a copy of its own Standard-N
/// stock, read once a minute; the server sends Standard-N product ids with each offer and a switch in the answer.
/// Nothing about the stock leaves the till (only the diagnostics zip HQ asks for).
/// </summary>
public partial class MainWindow
{
    private readonly DispatcherTimer _stockTimer = new();
    private StandardNDbLookup? _stockDb;
    private PharmacyStockCache? _stock;

    internal string StockStatus => _stock?.Describe() ?? "не используются";

    private void InitPharmacyStock()
    {
        if (_posmConfig == null || !_posmConfig.Enabled || !_posmConfig.StandardNDbEnabled || _stock != null) return;
        var db = new StandardNDbLookup(_posmConfig, Log);
        _stockDb = db;
        _stock = new PharmacyStockCache(db.ReadStockLots, Log);
        _stockTimer.Interval = PharmacyStockCache.RefreshEvery;
        _stockTimer.Tick += (_, _) => _ = RefreshStockQuietlyAsync();
        _stockTimer.Start();
        Closed += (_, _) => { _stockTimer.Stop(); _stockDb?.Dispose(); };
        _ = RefreshStockQuietlyAsync();
    }

    private async Task RefreshStockQuietlyAsync()
    {
        try { if (_stock != null) await _stock.RefreshIfDueAsync().ConfigureAwait(false); }
        catch (Exception error) { Log("Остатки Стандарт-Н: " + error.Message); }
    }

    /// <summary>Asks the server for spare offers only when this till can check its stock.</summary>
    private bool CanFilterByStock => _stock?.LastReadOk == true;

    /// <summary>
    /// Drops offers out of stock in this pharmacy and puts the stock on the rest. When the server switch is off or the
    /// base cannot be read, the offers stay as the server sent them (a sale is never blocked).
    /// </summary>
    private async Task<List<Recommendation>> KeepInStockAsync(RecommendResponse response, List<Recommendation> offers,
        CancellationToken token)
    {
        if (!response.StockFilter || _stock == null || offers.Count == 0) return offers;
        var stock = await _stock.GetAsync(token).ConfigureAwait(false);
        if (stock == null)
        {
            Log("POSM остатки: копии нет, подсказки без проверки остатка");
            return offers;
        }
        var result = PharmacyStockFilter.Apply(offers, stock);
        if (result.Hidden.Count > 0 || result.Unknown > 0)
            Log($"POSM остатки ({stock.ReadAt.ToLocalTime():HH:mm:ss}): показано {result.Shown.Count}, " +
                $"скрыто нет в наличии {result.Hidden.Count}, без проверки {result.Unknown}" +
                (result.Hidden.Count == 0 ? "" : ": " + string.Join(" | ", result.Hidden.Take(10)
                    .Select(h => $"{h.Offer.RecommendName} ({h.Answer.Basis})"))));
        return result.Shown;
    }
}
