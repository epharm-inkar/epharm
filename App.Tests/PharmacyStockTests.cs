using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using CustomerDisplay.Models.Posm;
using CustomerDisplay.Services;
using Xunit;

namespace CustomerDisplay.Tests;

public class PharmacyStockTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 5, 9, 0, 0, TimeSpan.Zero);

    private static PharmacyStockSnapshot Stock(params StockLot[] lots) => PharmacyStockSnapshot.Build(lots, Now);

    private static Recommendation Offer(string name, IEnumerable<string>? wares = null, params string[] barcodes) => new()
    {
        EventId = "e-" + name,
        Kind = "substitution",
        RecommendName = name,
        RecommendWareIds = wares?.ToList(),
        RecommendBarcodes = barcodes.ToList(),
    };

    [Fact]
    public void StockIsTheSumOfAllLotsOfTheProductMinusLotsIncluded()
    {
        // Депрес, Розыбакиева 190 (04.11.2026): lots +3 +3 +1 and -3 -1 -1 leave 2 packs at the till.
        var stock = Stock(new("w-depres", null, 3), new("W-DEPRES", null, 3), new("w-depres", null, 1),
            new("w-depres", null, -3), new("w-depres", null, -1), new("w-depres", null, -1));
        var answer = stock.Find(new[] { "W-Depres" }, null);
        Assert.Equal(StockVerdict.InStock, answer.Verdict);
        Assert.Equal(2m, answer.Quantity);
        Assert.Equal("ware", answer.Basis);
    }

    [Fact]
    public void AProductWithoutLotsOrWithNoiseOnlyIsOutOfStock()
    {
        var stock = Stock(new("w-a", null, 5), new("w-noise", null, -1e-15), new("w-noise", null, 2e-16));
        Assert.Equal(StockVerdict.OutOfStock, stock.Find(new[] { "w-missing" }, null).Verdict);
        Assert.Equal(StockVerdict.OutOfStock, stock.Find(new[] { "w-noise" }, null).Verdict);
        Assert.Equal(1, stock.Products);
    }

    [Fact]
    public void MinusLotsAboveThePlusLotsMeanNoStock()
    {
        var stock = Stock(new("w-a", null, 1), new("w-a", null, -2));
        var answer = stock.Find(new[] { "w-a" }, null);
        Assert.Equal(StockVerdict.OutOfStock, answer.Verdict);
        Assert.Equal(0m, answer.Quantity);
    }

    [Fact]
    public void SeveralWareIdsOfOneCatalogueProductAddUp()
    {
        var stock = Stock(new("w-a", null, 1), new("w-b", null, 2.5));
        var answer = stock.Find(new[] { "w-a", "w-b", "w-a" }, null);
        Assert.Equal(3.5m, answer.Quantity);
    }

    [Fact]
    public void WithoutWareIdsTheManufacturerBarcodeDecidesAndUnderscoreListsAreSplit()
    {
        var stock = Stock(new("w-teraflu", "4607045191357_4870223140649", 4), new("w-sold", "4600000000001", -0.0000001));
        var found = stock.Find(null, new[] { "4870223140649" });
        Assert.Equal(StockVerdict.InStock, found.Verdict);
        Assert.Equal("barcode", found.Basis);
        Assert.Equal(StockVerdict.OutOfStock, stock.Find(Array.Empty<string>(), new[] { "4600000000001" }).Verdict);
        // A barcode no lot carries cannot tell «not stocked» from «another barcode».
        Assert.Equal(StockVerdict.Unknown, stock.Find(null, new[] { "4999999999999" }).Verdict);
    }

    [Fact]
    public void WareIdsWinOverBarcodes()
    {
        var stock = Stock(new StockLot("w-a", "4600000000001", 3));
        Assert.Equal(StockVerdict.OutOfStock, stock.Find(new[] { "w-other" }, new[] { "4600000000001" }).Verdict);
    }

    [Fact]
    public void FilterHidesOffersOutOfStockAndPutsTheStockOnTheRest()
    {
        var stock = Stock(new("w-in", null, 7), new("w-out", null, 0.0000001));
        var result = PharmacyStockFilter.Apply(new[]
        {
            Offer("в наличии", new[] { "w-in" }),
            Offer("нет", new[] { "w-out" }),
            Offer("не продаётся", new[] { "w-none" }),
            Offer("без кодов", null, "4999999999999"),
        }, stock);
        Assert.Equal(new[] { "в наличии", "без кодов" }, result.Shown.Select(o => o.RecommendName));
        Assert.Equal(new[] { "нет", "не продаётся" }, result.Hidden.Select(h => h.Offer.RecommendName));
        Assert.Equal(1, result.Unknown);
        var balance = result.Shown[0].Balance!;
        Assert.Equal(7m, balance.PharmacyAvailableQty);
        Assert.Equal("confirmed", balance.Status);
        Assert.Equal(Now, balance.ObservedAt);
        Assert.Equal(PharmacyStockFilter.Source, balance.Source);
        Assert.Null(result.Shown[1].Balance);
        Assert.Equal("Остаток: аптека 7", RecommendationPopupModelBuilder.StockText(balance).Split(" · ")[0]);
    }

    [Fact]
    public void WithoutACopyEveryOfferStays()
    {
        var offers = new[] { Offer("a", new[] { "w-a" }), Offer("b") };
        var result = PharmacyStockFilter.Apply(offers, null);
        Assert.Equal(2, result.Shown.Count);
        Assert.Empty(result.Hidden);
    }

    [Fact]
    public async Task CacheReusesAFreshCopyAndRereadsAnOldOne()
    {
        var now = Now;
        var reads = 0;
        var cache = new PharmacyStockCache(() => { reads++; return new[] { new StockLot("w-a", null, reads) }; }, _ => { }, () => now);
        var first = await cache.GetAsync();
        Assert.Equal(1, reads);
        now = now.AddSeconds(100);
        Assert.Same(first, await cache.GetAsync());
        await cache.RefreshIfDueAsync();
        Assert.Equal(2, reads);
        now = now.AddSeconds(200);
        var third = await cache.GetAsync();
        Assert.Equal(3, reads);
        Assert.Equal(3m, third!.Find(new[] { "w-a" }, null).Quantity);
        Assert.True(cache.LastReadOk);
    }

    [Fact]
    public async Task AFailedReadGivesNoCopyAndIsLoggedOnce()
    {
        var now = Now;
        var logs = new List<string>();
        var fail = true;
        var cache = new PharmacyStockCache(() => fail ? throw new InvalidOperationException("нет доступа") : new[] { new StockLot("w", null, 1) },
            logs.Add, () => now);
        Assert.Null(await cache.GetAsync());
        Assert.Null(await cache.GetAsync());
        Assert.False(cache.LastReadOk);
        Assert.Equal(2, cache.Failures);
        Assert.Single(logs);
        Assert.Contains("нет доступа", cache.Describe());
        fail = false;
        Assert.NotNull(await cache.GetAsync());
        Assert.True(cache.LastReadOk);
    }

    [Fact]
    public async Task AnOldCopyIsNotUsedWhenTheRereadFails()
    {
        var now = Now;
        var fail = false;
        var cache = new PharmacyStockCache(() => fail ? throw new InvalidOperationException("x") : new[] { new StockLot("w", null, 1) },
            _ => { }, () => now);
        Assert.NotNull(await cache.GetAsync());
        fail = true;
        now = now.AddMinutes(5);
        Assert.Null(await cache.GetAsync());
    }

    [Fact]
    public void SplitBarcodesKeepsOnlyDigitCodes()
    {
        Assert.Equal(new[] { "4607045191357", "48702231" },
            PharmacyStockSnapshot.SplitBarcodes(" 4607045191357_abc_48702231_123 ").ToArray());
        Assert.Empty(PharmacyStockSnapshot.SplitBarcodes(null));
    }
}
