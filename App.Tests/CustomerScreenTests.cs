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
    [InlineData(true, false, true)]   // Ауэзова 109: «Только экран компьютера»
    [InlineData(true, true, false)]   // already on
    [InlineData(false, false, false)] // nothing works: leave it alone
    public void Second_screen_is_off_only_next_to_a_working_one(bool first, bool second, bool expected) =>
        Assert.Equal(expected, DisplayPaths.SecondIsOff(DisplayPaths.Connected(Path(1, true, first).Concat(Path(2, true, second)).ToArray())));

    [Fact]
    public void A_till_with_one_monitor_has_nothing_to_switch_on() =>
        Assert.False(DisplayPaths.SecondIsOff(DisplayPaths.Connected(Path(1, true, true).Concat(Path(2, false, false)).ToArray())));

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
    [InlineData("Daribar", "msedge", true)]  // Достык 248а: the loyalty page as an app
    [InlineData("Daribar", "chrome", true)]
    [InlineData("Daribar и еще 15 страниц — Профиль 1: Microsoft Edge", "msedge", false)] // Шернияза 51: her own browser
    [InlineData("Daribar", "zkassa", false)]
    [InlineData("WhatsApp", "chrome", false)]
    [InlineData(null, null, false)]
    public void Only_the_loyalty_window_of_Daribar_is_put_away(string? title, string? process, bool expected) =>
        Assert.Equal(expected, ForeignWindows.IsDaribar(title, process));

    [Theory]
    [InlineData(@"MONITOR\CHR7511\{4d36e96e-e325-11ce-bfc1-08002be10318}\0005", "CHR7511")]
    [InlineData(@"MONITOR\chr7511\{4d36e96e-e325-11ce-bfc1-08002be10318}\0001", "CHR7511")] // the same panel, a new number
    [InlineData("", null)]
    [InlineData(null, null)]
    public void Monitor_is_known_by_its_model(string? id, string? expected) => Assert.Equal(expected, MainScreenChoice.ModelOf(id));

    [Theory]
    [InlineData("BOE0C82,CHR7511", true, "CHR7511")] // repeated: the pharmacist's panel, whatever the order
    [InlineData("BOE06A5,BOE0C0C", true, null)]      // repeated on unknown panels: nobody can tell, nothing is changed
    [InlineData("BOE06A5", false, "BOE06A5")]
    [InlineData("", false, null)]
    public void Screen_that_must_stay_main(string models, bool repeated, string? expected) =>
        Assert.Equal(expected, MainScreenChoice.Expected(models.Split(',', StringSplitOptions.RemoveEmptyEntries), repeated));

    private const string Till = @"MONITOR\CHR7511\{4d36e96e-e325-11ce-bfc1-08002be10318}\0005";

    [Theory]
    [InlineData(Till, 59, true, true, true)]
    [InlineData(Till, 60, true, true, true)] // a saved 60 Hz may start with a dark lamp too (Ауелбекова 155)
    [InlineData(@"monitor\chr7511\{4d36e96e-e325-11ce-bfc1-08002be10318}\0005", 60, true, true, true)]
    [InlineData(Till, 75, true, true, false)] // somebody chose another rate
    [InlineData(Till, 60, false, true, false)] // nothing to switch to
    [InlineData(Till, 59, true, false, false)]
    [InlineData(@"MONITOR\BOE06A5\{4d36e96e-e325-11ce-bfc1-08002be10318}\0001", 60, true, true, false)] // another computer
    [InlineData(null, 60, true, true, false)]
    public void Only_the_known_panel_is_switched(string? panel, int frequency, bool canOther, bool canUsual, bool expected) =>
        Assert.Equal(expected, MainScreenRate.Switchable(panel, frequency, canOther, canUsual));

    private static readonly DateTime Start = new(2026, 12, 25, 3, 0, 0, DateTimeKind.Utc);

    private const string BoePanel = @"MONITOR\BOE0C82\{4d36e96e-e325-11ce-bfc1-08002be10318}\0007";

    [Theory]
    [InlineData(Till, BoePanel, true)] // Титова 33б, Засядко 54, 28.12.2026
    [InlineData(Till, Till, false)]
    [InlineData(BoePanel, Till, false)]
    [InlineData(Till, @"MONITOR\SAM0365\{4d36e96e-e325-11ce-bfc1-08002be10318}\0002", false)] // her own second monitor
    [InlineData(@"MONITOR\BOE06A5\{4d36e96e-e325-11ce-bfc1-08002be10318}\0001", BoePanel, false)] // another computer
    [InlineData(null, null, false)]
    public void Register_is_lost_only_on_the_customer_panel(string? main, string? register, bool expected) =>
        Assert.Equal(expected, CashierPlace.IsLost(main, register));

    [Theory]
    [InlineData("Касса v2.2.7.19 Автоматизация Стандарт-Н", "zkassa", "TMainForm", true)]
    [InlineData("WhatsApp", "chrome", "Chrome_WidgetWin_1", true)]
    [InlineData("Документы", "explorer", "CabinetWClass", true)]
    [InlineData("Program Manager", "explorer", "Progman", false)]
    [InlineData("", "explorer", "Shell_SecondaryTrayWnd", false)]
    [InlineData("Дисплей покупателя", "zkassa", "TForm", false)]
    [InlineData("CompatWindow", "zkassa", "TForm", false)] // Айнабулак-3 88
    [InlineData("Daribar", "msedge", "Chrome_WidgetWin_1", false)]
    [InlineData("Касса", null, "TMainForm", false)]
    public void Windows_that_go_back_to_the_pharmacist(string title, string? process, string windowClass, bool expected) =>
        Assert.Equal(expected, CashierPlace.GoesBack(title, process, windowClass));

    [Theory]
    [InlineData(2020, 100, 400, 300, 100, 100)]    // the same distance from the corner
    [InlineData(1900, -20, 400, 300, 0, 0)]        // over the edge
    [InlineData(3000, 700, 1800, 1000, 120, 80)]   // large: pulled in whole
    [InlineData(2000, 0, 2500, 1200, 0, 0)]        // larger than the screen: from its corner
    public void Window_is_placed_inside_the_work_screen(int left, int top, int width, int height, int expectedLeft, int expectedTop)
    {
        var place = CashierPlace.Place(left, top, width, height, new CashierPlace.Area(1920, 0, 1366, 768), new CashierPlace.Area(0, 0, 1920, 1080));
        Assert.Equal((expectedLeft, expectedTop), (place.Left, place.Top));
    }

    [Fact]
    public void Daribar_that_comes_back_goes_down_then_to_the_taskbar()
    {
        var daribar = new DaribarRetreat();
        Assert.Equal(DaribarStep.Raise, daribar.Next(Start));
        Assert.Equal(DaribarStep.Lower, daribar.Next(Start.AddSeconds(3)));
        for (var i = 0; i < DaribarRetreat.MaxMinimizes; i++)
            Assert.Equal(DaribarStep.Minimize, daribar.Next(Start.AddSeconds(6 + 3 * i)));
        Assert.Equal(DaribarStep.Raise, daribar.Next(Start.AddSeconds(30))); // it is opened again each time: no fight
        Assert.Equal(DaribarStep.Raise, daribar.Next(Start.AddHours(1)));
        Assert.Equal(DaribarStep.Lower, daribar.Next(Start.AddHours(1).AddSeconds(3)));
    }


    [Fact]
    public void Lamp_is_switched_once_per_request()
    {
        var lamp = new LampSwitch();
        Assert.False(lamp.TryBegin(Start));
        lamp.Ask(Start.AddSeconds(30));
        Assert.False(lamp.TryBegin(Start.AddSeconds(29)));
        Assert.True(lamp.TryBegin(Start.AddSeconds(30)));
        Assert.False(lamp.TryBegin(Start.AddSeconds(31))); // the first switch is still running
        lamp.End(true, Start.AddSeconds(33));
        Assert.False(lamp.TryBegin(Start.AddDays(1)));
        lamp.Ask(Start.AddDays(1)); // woke up
        Assert.True(lamp.TryBegin(Start.AddDays(1)));
    }

    [Fact]
    public void Lamp_gives_up_after_three_failures_until_asked_again()
    {
        var lamp = new LampSwitch();
        var now = Start;
        lamp.Ask(now);
        for (var attempt = 0; attempt < LampSwitch.MaxFailures; attempt++)
        {
            Assert.True(lamp.TryBegin(now));
            lamp.End(false, now);
            Assert.False(lamp.TryBegin(now));
            now += LampSwitch.Retry;
        }
        Assert.False(lamp.TryBegin(now.AddHours(5)));
        lamp.Ask(now);
        Assert.True(lamp.TryBegin(now));
    }

    [Fact]
    public void Wake_up_during_a_switch_is_not_lost()
    {
        var lamp = new LampSwitch();
        lamp.Ask(Start);
        Assert.True(lamp.TryBegin(Start));
        lamp.Ask(Start.AddSeconds(30));
        lamp.End(true, Start.AddSeconds(3));
        Assert.True(lamp.TryBegin(Start.AddSeconds(30)));
    }

    [Fact]
    public void Postponed_switch_is_made_later()
    {
        var lamp = new LampSwitch();
        lamp.Ask(Start);
        Assert.True(lamp.TryBegin(Start));
        lamp.Postpone(); // a receipt was opened
        Assert.True(lamp.TryBegin(Start.AddSeconds(3)));
    }

    [Fact]
    public void Monitor_blinking_from_our_own_switch_does_not_start_another()
    {
        var lamp = new LampSwitch();
        lamp.Ask(Start);
        Assert.True(lamp.TryBegin(Start));
        lamp.AskAfterReturn(Start.AddSeconds(2), Start.AddSeconds(32)); // during the switch
        lamp.End(true, Start.AddSeconds(3));
        lamp.AskAfterReturn(Start.AddSeconds(9), Start.AddSeconds(39)); // just after it
        Assert.False(lamp.TryBegin(Start.AddMinutes(2)));
        var later = Start.AddHours(1); // somebody unplugged the monitor and put it back
        lamp.AskAfterReturn(later, later.AddSeconds(30));
        Assert.True(lamp.TryBegin(later.AddSeconds(30)));
    }

    [Theory]
    [InlineData("was=43\r\n", 43)]
    [InlineData("was=100", 100)]
    [InlineData("", null)] // no such panel
    [InlineData("Get-WmiObject : не поддерживается", null)]
    [InlineData(null, null)]
    public void Brightness_answer_is_read(string? answer, int? expected) =>
        Assert.Equal(expected, MainScreenBrightness.Parse(answer));

    [Theory]
    [InlineData(@"MONITOR\BOE0C82\{4d36e96e-e325-11ce-bfc1-08002be10318}\0002", true)]
    [InlineData(@"MONITOR\AUO105C\{4d36e96e-e325-11ce-bfc1-08002be10318}\0002", true)]
    [InlineData(@"MONITOR\BOE06A5\{4d36e96e-e325-11ce-bfc1-08002be10318}\0002", false)]
    [InlineData(null, false)]
    public void Brightness_is_set_only_next_to_the_proven_customer_panel(string? panel, bool expected) =>
        Assert.Equal(expected, MainScreenBrightness.Proven(panel));

    [Fact]
    public void Brightness_chosen_by_HQ_survives_a_restart_and_a_new_choice_replaces_it()
    {
        var folder = System.IO.Path.Combine(System.IO.Path.GetTempPath(), "epharm-brightness-" + Guid.NewGuid().ToString("N"));
        var path = System.IO.Path.Combine(folder, "main-brightness.json");
        try
        {
            Assert.Null(MainScreenBrightnessChoice.Load(path));
            MainScreenBrightnessChoice.Save(path, 43);
            Assert.Equal(43, MainScreenBrightnessChoice.Load(path));
            MainScreenBrightnessChoice.Save(path, 0);
            Assert.Equal(0, MainScreenBrightnessChoice.Load(path));
            foreach (var broken in new[] { "", "{", "[]", "{}", "{\"percent\":\"43\"}", "{\"percent\":101}", "{\"percent\":-1}" })
            {
                File.WriteAllText(path, broken);
                Assert.Null(MainScreenBrightnessChoice.Load(path));
            }
        }
        finally { if (Directory.Exists(folder)) Directory.Delete(folder, true); }
    }

    [Theory]
    [InlineData(-1)]
    [InlineData(101)]
    public async Task Brightness_out_of_range_never_reaches_Windows(int percent) =>
        await Assert.ThrowsAsync<ArgumentOutOfRangeException>(() => MainScreenBrightness.SetAsync(percent));
}
