using CustomerDisplay.Services;
using Xunit;

/// <summary>INK-738: the board's answer decides whether the customer screen glows, silence is never read as «on».</summary>
public sealed class DisplayProbeTests
{
    [Theory]
    [InlineData(-1, "не отвечает")]
    [InlineData(1, "включён")]
    [InlineData(0x0101, "включён")]
    [InlineData(4, "выключен (4)")]
    [InlineData(5, "выключен кнопкой (5)")]
    [InlineData(0, "неизвестно (0)")]
    public void Power_mode_is_named(int value, string expected) => Assert.Equal(expected, DisplayProbe.PowerText(value));

    [Fact]
    public void Silent_board_has_no_brightness()
    {
        Assert.Equal("не отвечает", DisplayProbe.ValueText(-1));
        Assert.Equal("0", DisplayProbe.ValueText(0));
    }

    [Fact]
    public void Mode_lists_the_rates_of_the_current_size_only() =>
        Assert.Equal("1366x768@40 Гц; сохранён 1366x768@60 Гц; умеет 40, 60 Гц",
            DisplayModes.Text("1366x768@40", "1366x768@60", new[] { "800x600@75", "1366x768@40", "1366x768@60", "1366x768@60" }));

    [Fact]
    public void Unknown_mode_is_said_so()
    {
        Assert.Equal("неизвестен", DisplayModes.Text(null, null, new string[0]));
        Assert.Equal("1366x768@60 Гц; сохранён неизвестно; умеет неизвестно", DisplayModes.Text("1366x768@60", null, new string[0]));
    }
}
