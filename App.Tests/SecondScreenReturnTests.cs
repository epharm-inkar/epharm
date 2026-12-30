using System;
using System.IO;
using CustomerDisplay.Services;
using Xunit;

/// <summary>INK-738: the till gives the customer screen back by itself, but never becomes a blinking screen.</summary>
public sealed class SecondScreenReturnTests : IDisposable
{
    private const string Work = "MONITOR\\CHR7511\\", Customer = "MONITOR\\BOE0C82\\", CustomerToo = "MONITOR\\AUO105C\\", Other = "MONITOR\\SAM0F99\\";
    private static readonly DateTime Noon = new DateTime(2026, 12, 30, 12, 0, 0, DateTimeKind.Local).ToUniversalTime();
    private readonly string _folder = Path.Combine(Path.GetTempPath(), "epharm-return-" + Guid.NewGuid().ToString("N"));
    private string State => Path.Combine(_folder, "state.txt");

    public void Dispose() { if (Directory.Exists(_folder)) Directory.Delete(_folder, true); }

    private static bool OffFor(SecondScreenReturn screen, DateTime from, TimeSpan time, bool receipt = false)
    {
        screen.IsDue(from, receipt);
        return screen.IsDue(from + time, receipt);
    }

    [Fact]
    public void Waits_until_the_screen_has_been_off_for_a_while()
    {
        var screen = new SecondScreenReturn(State);
        Assert.False(screen.IsDue(Noon, false));
        Assert.False(screen.IsDue(Noon + TimeSpan.FromMinutes(2), false));
        Assert.True(screen.IsDue(Noon + SecondScreenReturn.Settle, false));
    }

    [Fact]
    public void Never_with_a_receipt_open() =>
        Assert.False(OffFor(new SecondScreenReturn(State), Noon, TimeSpan.FromHours(1), receipt: true));

    [Fact]
    public void A_screen_that_came_back_starts_the_wait_again()
    {
        var screen = new SecondScreenReturn(State);
        screen.IsDue(Noon, false);
        screen.SeenOn();
        Assert.False(screen.IsDue(Noon + SecondScreenReturn.Settle, false));
    }

    [Fact]
    public void Twice_a_day_also_over_restarts_and_again_tomorrow()
    {
        var at = Noon;
        for (var time = 0; time < SecondScreenReturn.PerDay; time++, at += TimeSpan.FromHours(1))
        {
            var till = new SecondScreenReturn(State); // a new start each time
            Assert.True(OffFor(till, at, SecondScreenReturn.Settle));
            Assert.True(till.Begin(at + SecondScreenReturn.Settle, true));
        }
        Assert.False(OffFor(new SecondScreenReturn(State), at, SecondScreenReturn.Settle));
        Assert.True(OffFor(new SecondScreenReturn(State), Noon + TimeSpan.FromDays(1), SecondScreenReturn.Settle));
    }

    [Fact]
    public void A_pause_between_tries_and_a_till_without_the_panels_does_not_spend_them()
    {
        var screen = new SecondScreenReturn(State);
        Assert.True(OffFor(screen, Noon, SecondScreenReturn.Settle));
        Assert.True(screen.Begin(Noon, false));
        Assert.False(screen.IsDue(Noon + TimeSpan.FromMinutes(29), false));
        Assert.True(screen.IsDue(Noon + SecondScreenReturn.Pause, false));
        Assert.False(File.Exists(State));
    }

    [Fact]
    public void A_lost_register_ends_the_tries_for_today()
    {
        new SecondScreenReturn(State).GiveUpToday(Noon);
        Assert.False(OffFor(new SecondScreenReturn(State), Noon, TimeSpan.FromHours(2)));
    }

    [Theory]
    [InlineData("")]
    [InlineData("2026-12-30")]
    [InlineData("2026-12-30 много")]
    public void A_broken_file_counts_as_none(string text)
    {
        Directory.CreateDirectory(_folder);
        File.WriteAllText(State, text);
        Assert.True(OffFor(new SecondScreenReturn(State), Noon, SecondScreenReturn.Settle));
    }

    [Fact]
    public void A_count_that_cannot_be_saved_means_no_switch()
    {
        Directory.CreateDirectory(State); // a folder where the file should be
        Assert.False(new SecondScreenReturn(State).Begin(Noon, true));
    }

    [Fact]
    public void Only_the_known_pair_of_panels()
    {
        Assert.True(SecondScreenReturn.IsAllInOne(new[] { Work, Customer }));
        Assert.True(SecondScreenReturn.IsAllInOne(new[] { CustomerToo, Work }));
        Assert.False(SecondScreenReturn.IsAllInOne(new[] { Work, Other }));
        Assert.False(SecondScreenReturn.IsAllInOne(new[] { Other, Customer }));
        Assert.False(SecondScreenReturn.IsAllInOne(new[] { Work }));
        Assert.False(SecondScreenReturn.IsAllInOne(new[] { Work, Customer, Other }));
        Assert.False(SecondScreenReturn.IsAllInOne(new string[0]));
    }
}
