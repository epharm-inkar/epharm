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
}
