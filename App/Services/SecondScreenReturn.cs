using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;

namespace CustomerDisplay.Services
{
    /// <summary>
    /// When the till itself gives the customer screen back (INK-738). Somebody presses Win+P, and the screen stays dark until
    /// HQ notices: Курмангазы 3 was switched on from afar on 27.12.2026 and was off again two days later. Only on the all-in-one
    /// tills, whose two panels are known. Twice a day at most, also over restarts: whoever switches it off a third time means it.
    /// </summary>
    public sealed class SecondScreenReturn
    {
        public const int PerDay = 2;
        public static readonly TimeSpan Settle = TimeSpan.FromMinutes(3);
        public static readonly TimeSpan Pause = TimeSpan.FromMinutes(30);

        private readonly string _path;
        private DateTime? _offSince;
        private DateTime? _lastTry;

        public SecondScreenReturn(string path) { _path = path; }

        public static string DefaultPath => Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Epharm", "second-screen-returns.txt");

        /// <summary>One work panel and one customer panel, nothing else: a third monitor or another computer is left alone.</summary>
        public static bool IsAllInOne(IReadOnlyList<string> panels)
        {
            if (panels.Count != 2) return false;
            return (MainScreenRate.IsWorkPanel(panels[0]) && MainScreenBrightness.Proven(panels[1])) ||
                (MainScreenRate.IsWorkPanel(panels[1]) && MainScreenBrightness.Proven(panels[0]));
        }

        /// <summary>Two monitors work: the next time counts from its own beginning.</summary>
        public void SeenOn() { _offSince = null; }

        /// <summary>Windows has one monitor now. True when it is time to look at the video card and switch.</summary>
        public bool IsDue(DateTime now, bool receiptOpen)
        {
            if (_offSince == null || now < _offSince) _offSince = now;
            if (receiptOpen || now - _offSince < Settle) return false;
            if (_lastTry != null && now >= _lastTry && now - _lastTry < Pause) return false;
            return UsedOn(now) < PerDay;
        }

        /// <summary>Nothing to switch on here, or the switch is about to begin. False: the count was not saved, so do not switch.</summary>
        public bool Begin(DateTime now, bool counts)
        {
            _lastTry = now;
            return !counts || Save(now, UsedOn(now) + 1);
        }

        /// <summary>The register did not leave the customer screen: sales come first, no more tries today.</summary>
        public void GiveUpToday(DateTime now) { Save(now, PerDay); }

        private int UsedOn(DateTime now)
        {
            try
            {
                if (!File.Exists(_path)) return 0;
                var parts = File.ReadAllText(_path).Trim().Split(' ');
                int used;
                if (parts.Length != 2 || !int.TryParse(parts[1], NumberStyles.None, CultureInfo.InvariantCulture, out used)) return 0;
                return parts[0] == DayOf(now) ? used : 0;
            }
            catch (IOException) { return PerDay; } // cannot count: better a dark screen than one that blinks without end
            catch (UnauthorizedAccessException) { return PerDay; }
        }

        private bool Save(DateTime now, int used)
        {
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(_path)!);
                File.WriteAllText(_path, DayOf(now) + " " + used.ToString(CultureInfo.InvariantCulture));
                return true;
            }
            catch (IOException) { return false; }
            catch (UnauthorizedAccessException) { return false; }
        }

        private static string DayOf(DateTime now) { return now.ToLocalTime().ToString("yyyy-MM-dd", CultureInfo.InvariantCulture); }
    }
}
