using CustomerDisplay.Models.Posm;
using Xunit;

namespace CustomerDisplay.Tests;

public sealed class NewYearSeasonTests
{
    [Theory]
    [InlineData(2026, 11, 30, false)]
    [InlineData(2026, 12, 1, true)]
    [InlineData(2026, 12, 31, true)]
    [InlineData(2027, 1, 10, true)]
    [InlineData(2027, 1, 11, false)]
    [InlineData(2027, 6, 1, false)]
    public void IsOn_FromFirstOfDecemberToTenthOfJanuary(int year, int month, int day, bool expected) =>
        Assert.Equal(expected, NewYearSeason.IsOn(new System.DateTime(year, month, day, 12, 0, 0)));
}
