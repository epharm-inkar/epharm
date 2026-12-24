using System;
using System.Linq;
using CustomerDisplay.Services;
using Xunit;

/// <summary>INK-738: a connected monitor that Windows does not use must be told from a till without a customer screen.</summary>
public sealed class CustomerScreenTests
{
    private static byte[] Path(uint id, bool available, bool active)
    {
        var path = new byte[72];
        BitConverter.GetBytes(7L).CopyTo(path, 20);
        BitConverter.GetBytes(id).CopyTo(path, 28);
        BitConverter.GetBytes(available ? 1 : 0).CopyTo(path, 60);
        BitConverter.GetBytes(active ? 1u : 0u).CopyTo(path, 68);
        return path;
    }

    [Fact]
    public void Connected_but_unused_monitor_is_listed_once()
    {
        var paths = new[] { Path(1, true, true), Path(2, true, false), Path(2, true, false), Path(3, false, false) }.SelectMany(p => p).ToArray();
        var targets = DisplayPaths.Connected(paths);
        Assert.Equal(new[] { (1u, true), (2u, false) }, targets.Select(t => (t.Id, t.Active)));
    }

    [Fact]
    public void Active_path_wins_whatever_the_order()
    {
        var target = Assert.Single(DisplayPaths.Connected(Path(5, true, false).Concat(Path(5, true, true)).Concat(Path(5, true, false)).ToArray()));
        Assert.True(target.Active);
    }

    [Theory]
    [InlineData(5u, "HDMI")]
    [InlineData(11u, "встроенный eDP")]
    [InlineData(0x80000000u, "встроенный")]
    [InlineData(99u, "разъём 99")]
    public void Connector_is_named(uint value, string expected) => Assert.Equal(expected, DisplayPaths.CableText(value));

    [Fact]
    public void No_paths_give_no_monitors() => Assert.Empty(DisplayPaths.Connected(new byte[0]));

    [Theory]
    [InlineData(1u, "только экран компьютера")]
    [InlineData(4u, "расширить")]
    [InlineData(0u, "неизвестно (0)")]
    public void Topology_is_named(uint value, string expected) => Assert.Equal(expected, DisplayPaths.TopologyText(value));

    [Theory]
    [InlineData(1920, 0, 3286, 768, true)]
    [InlineData(1912, -8, 3294, 776, true)] // maximized: the invisible frame
    [InlineData(1920, 0, 3013, 614, false)] // Аксай 1 15: 80% of the screen
    [InlineData(0, 0, 1920, 1080, false)]   // on the pharmacist's monitor
    public void Window_fills_the_customer_screen(int left, int top, int right, int bottom, bool expected) =>
        Assert.Equal(expected, ForeignWindows.Matches(left, top, right, bottom, 1920, 0, 1366, 768));

    [Fact]
    public void Cover_is_looked_for_inside_the_customer_screen_only()
    {
        var points = ForeignWindows.ProbePoints(1920, 0, 1366, 768);
        Assert.Equal(5, points.Count);
        Assert.All(points, p => Assert.True(p.Key > 1920 && p.Key < 1920 + 1366 && p.Value > 0 && p.Value < 768));
    }

    [Theory]
    [InlineData("Дисплей покупателя", "zkassa", true)]
    [InlineData("Дисплей покупателя", "ZKASSA", true)]
    [InlineData("Дисплей покупателя", "chrome", false)] // another program with the same title
    [InlineData("Касса v2.2.7.19 Автоматизация Стандарт-Н", "zkassa", false)] // the cash register itself
    [InlineData("Настройки", "zkassa", false)]
    [InlineData("", "zkassa", false)]
    [InlineData(null, null, false)]
    public void Only_the_customer_window_of_StandardN_is_hidden(string? title, string? process, bool expected) =>
        Assert.Equal(expected, StandardNCustomerWindow.IsIt(title, process));

    [Theory]
    [InlineData(@"MONITOR\CHR7511\{4d36e96e-e325-11ce-bfc1-08002be10318}\0005", 59, true, true)]
    [InlineData(@"monitor\chr7511\{4d36e96e-e325-11ce-bfc1-08002be10318}\0005", 59, true, true)]
    [InlineData(@"MONITOR\CHR7511\{4d36e96e-e325-11ce-bfc1-08002be10318}\0005", 60, true, false)] // already lit
    [InlineData(@"MONITOR\CHR7511\{4d36e96e-e325-11ce-bfc1-08002be10318}\0005", 59, false, false)] // no such mode
    [InlineData(@"MONITOR\BOE06A5\{4d36e96e-e325-11ce-bfc1-08002be10318}\0001", 59, true, false)] // another computer
    [InlineData(null, 59, true, false)]
    public void Only_the_known_panel_at_59_hertz_is_switched(string? panel, int frequency, bool canSixty, bool expected) =>
        Assert.Equal(expected, MainScreenRate.Needed(panel, frequency, canSixty));
}
