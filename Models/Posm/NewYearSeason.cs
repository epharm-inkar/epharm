namespace CustomerDisplay.Models.Posm;

/// <summary>
/// The till's recommendation popup wears its New Year look (tinsel with toys over the header) from 1 December to
/// 10 January (owner, 04.12.2026: the popup only, nothing else changes).
/// </summary>
public static class NewYearSeason
{
    public static bool IsOn(System.DateTime now) => now.Month == 12 || (now.Month == 1 && now.Day <= 10);
}
