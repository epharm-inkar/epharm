using System;
using System.Diagnostics;
using System.Linq;
using CustomerDisplay.Config;
using CustomerDisplay.Services;
using Xunit;

namespace CustomerDisplay.Tests;

/// <summary>
/// Runs only against a real Firebird with a Standard-N-like WAREBASE (EPHARM_TEST_FIREBIRD=host:port:path:password),
/// for example the throwaway Firebird 2.5 container described in docs/05-posm-client.md («Остатки аптеки»).
/// </summary>
public class PharmacyStockFirebirdTests
{
    private static EpharmConfig? Config()
    {
        var spec = Environment.GetEnvironmentVariable("EPHARM_TEST_FIREBIRD");
        if (string.IsNullOrWhiteSpace(spec)) return null;
        var parts = spec.Split(':', 4);
        return new EpharmConfig
        {
            StandardNDbEnabled = true,
            StandardNDbHost = parts[0],
            StandardNDbPort = int.Parse(parts[1]),
            StandardNDbPath = parts[2],
            StandardNDbUser = "SYSDBA",
            StandardNDbPassword = parts[3],
            StandardNDbTimeoutMs = 3000,
        };
    }

    [Fact]
    public void ReadsOnlyNonZeroLotsWithoutTheServiceStores()
    {
        var cfg = Config();
        if (cfg == null) return;
        using var db = new StandardNDbLookup(cfg, _ => { });
        var watch = Stopwatch.StartNew();
        var lots = db.ReadStockLots();
        watch.Stop();
        // Fixture: 40 000 lots; 4 000 with +2 (40 of them in the fixed-assets store), 371 with -1, the rest 0 or noise.
        Assert.Equal(4331, lots.Count);
        Assert.DoesNotContain(lots, lot => Math.Abs(lot.Quantity) < 0.0005);
        var stock = PharmacyStockSnapshot.Build(lots, DateTimeOffset.UtcNow);
        Assert.Equal(StockVerdict.InStock, stock.Find(new[] { "ware-10" }, null).Verdict);
        Assert.Equal(StockVerdict.OutOfStock, stock.Find(new[] { "WARE-1" }, null).Verdict);
        Assert.Equal(StockVerdict.InStock, stock.Find(null, new[] { "4600000000010" }).Verdict);
        Console.WriteLine($"stock read: {lots.Count} lots, {stock.Products} products, {watch.ElapsedMilliseconds} ms");

        var csv = db.StockResearchCsv();
        Assert.StartsWith("PART_ID;WARE_ID;SNAME", csv);
        Assert.DoesNotContain("ОШИБКА", csv);
        var schema = db.StockSchemaText();
        Assert.Contains("index WAREBASE WAREBASE_IDX3 QUANT", schema);
        Assert.Contains("column WAREBASE QUANT", schema);
        Assert.True(csv.Split('\n').Count(line => line.Length > 0) > 4000);
    }
}
