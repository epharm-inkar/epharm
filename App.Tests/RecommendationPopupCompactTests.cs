using System.Collections.Generic;
using System.IO;
using System.Linq;
using CustomerDisplay.Models.Posm;
using CustomerDisplay.Services;
using Xunit;

namespace CustomerDisplay.Core.Tests;

/// <summary>
/// 16.12.2026 (owner and Саша): the offer popup covered the receipt and opened again after ×. It now stands in the
/// bottom-right corner or where it was dragged, lists the biggest bonus first with equal bonuses shuffled per
/// receipt, and the pair «basket product + offer» closed with × has its own key.
/// </summary>
public sealed class RecommendationPopupCompactTests
{
    private static readonly PixelRect Screen = new(0, 0, 1920, 1040);

    [Fact]
    public void WithoutAStoredPlaceThePopupStandsInTheBottomRightCorner()
    {
        var point = PopupWindowPlacement.FromCornerOffset(Screen, 500, 400, null);
        Assert.Equal(new PixelPoint(1920 - 500 - 20, 1040 - 400 - 20), point);
    }

    [Fact]
    public void TheDraggedPlaceIsKeptAsAGapFromTheBottomRightCornerAndComesBack()
    {
        var dragged = new PixelRect(300, 200, 500, 400);
        var offset = PopupWindowPlacement.CornerOffset(Screen, dragged);
        Assert.Equal(new PixelPoint(1120, 440), offset);
        // Same height: exactly where it was dropped. Taller: it grows upwards from the same bottom edge.
        Assert.Equal(new PixelPoint(300, 200), PopupWindowPlacement.FromCornerOffset(Screen, 500, 400, offset));
        Assert.Equal(new PixelPoint(300, 100), PopupWindowPlacement.FromCornerOffset(Screen, 500, 500, offset));
    }

    [Fact]
    public void AStoredPlaceNeverPutsThePopupOffAScreen()
    {
        var small = new PixelRect(0, 0, 1024, 728);
        var point = PopupWindowPlacement.FromCornerOffset(small, 500, 600, new PixelPoint(900, 500));
        Assert.Equal(new PixelPoint(0, 0), point);
        Assert.Equal(new PixelPoint(0, 0), PopupWindowPlacement.CornerOffset(small, new PixelRect(600, 400, 500, 400)));
    }

    [Fact]
    public void ThePlaceSurvivesARestartAndABrokenFileFallsBackToTheCorner()
    {
        var dir = Directory.CreateTempSubdirectory("popup-place-");
        var path = Path.Combine(dir.FullName, "Epharm", "popup-position.json");
        try
        {
            Assert.Null(PopupPositionStore.Load(path));
            PopupPositionStore.Save(path, new PixelPoint(1120, 440));
            Assert.Equal(new PixelPoint(1120, 440), PopupPositionStore.Load(path));
            File.WriteAllText(path, "{ not json");
            Assert.Null(PopupPositionStore.Load(path));
        }
        finally
        {
            dir.Delete(true);
        }
    }

    private static Recommendation Offer(string name, int bonus, string trigger = "4600000000017", bool substitution = true) => new()
    {
        EventId = name, RuleId = "r-" + name, Kind = substitution ? "substitution" : "crosssell",
        RecommendName = name, RecommendBarcode = "bc-" + name, Bonus = bonus, RecommendPrice = 1000,
        TriggerBarcode = trigger, TriggerName = "Товар " + trigger,
    };

    [Fact]
    public void TheBiggestBonusComesFirstAndEqualBonusesKeepOneOrderInAReceipt()
    {
        RecommendationPopupModelBuilder.TieSeed = 7;
        var offers = new List<Recommendation>
        {
            Offer("a", 50), Offer("b", 200), Offer("c", 200), Offer("d", 0), Offer("e", 200), Offer("f", 120),
        };
        var first = RecommendationPopupModelBuilder.LimitPerTrigger(offers).Select(r => r.RecommendName).ToList();
        Assert.Equal(5, first.Count);
        Assert.Equal(new[] { "b", "c", "e" }, first.Take(3).OrderBy(n => n));
        Assert.Equal(new[] { "f", "a" }, first.Skip(3));
        // The server may answer in another order on the next scan: the rows on screen must not jump.
        offers.Reverse();
        Assert.Equal(first, RecommendationPopupModelBuilder.LimitPerTrigger(offers).Select(r => r.RecommendName));
    }

    [Fact]
    public void AcrossReceiptsEveryOfferWithTheTopBonusGetsTheFirstRow()
    {
        var offers = Enumerable.Range(1, 5).Select(i => Offer("p" + i, 200)).ToList();
        var leaders = new HashSet<string>();
        for (var seed = 0; seed < 200; seed++)
        {
            RecommendationPopupModelBuilder.TieSeed = seed;
            leaders.Add(RecommendationPopupModelBuilder.LimitPerTrigger(offers)[0].RecommendName);
        }
        Assert.Equal(5, leaders.Count);
    }

    [Fact]
    public void ProductsKeepTheServerOrderAndEachGetsItsOwnFiveOffers()
    {
        RecommendationPopupModelBuilder.TieSeed = 1;
        var offers = new List<Recommendation>
        {
            Offer("x1", 10, "B"), Offer("y1", 300, "A"), Offer("x2", 90, "B"), Offer("z", 500, "B", substitution: false),
        };
        var result = RecommendationPopupModelBuilder.LimitPerTrigger(offers);
        Assert.Equal(new[] { "x2", "x1", "z", "y1" }, result.Select(r => r.RecommendName));
    }

    [Fact]
    public void TheClosedPairIsTheBasketProductWithTheOfferedProduct()
    {
        var a = Offer("n", 200, "4600000000017");
        var sameOfferOtherProduct = Offer("n", 200, "4600000000024");
        var sameOfferNewEvent = Offer("n", 200, "4600000000017");
        sameOfferNewEvent.EventId = "another-event";
        Assert.Equal(RecommendationPopupModelBuilder.DismissKey(a), RecommendationPopupModelBuilder.DismissKey(sameOfferNewEvent));
        Assert.NotEqual(RecommendationPopupModelBuilder.DismissKey(a), RecommendationPopupModelBuilder.DismissKey(sameOfferOtherProduct));
    }
}
