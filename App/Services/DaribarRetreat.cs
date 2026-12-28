using System;

namespace CustomerDisplay.Services
{
    public enum DaribarStep { Raise, Lower, Minimize }

    /// <summary>
    /// Daribar's loyalty window against the clips (INK-738). On Достык 248а raising the clips works every time, and the
    /// window is above them again a moment later: the log said «ролики снова сверху» while customers saw Daribar for days.
    /// So a window that comes back is not raised over for ever: down, then to the taskbar. Something may open it again each
    /// time; after <see cref="MaxMinimizes"/> tries it is only raised over, not to disturb the pharmacist every three seconds.
    /// </summary>
    public sealed class DaribarRetreat
    {
        public const int MaxMinimizes = 5;
        public static readonly TimeSpan Calm = TimeSpan.FromMinutes(10);

        private DateTime? _last;
        private int _times;

        /// <summary>How many times in a row it has covered the clips.</summary>
        public int Times { get { return _times; } }

        public DaribarStep Next(DateTime now)
        {
            if (_last == null || now - _last > Calm || now < _last) _times = 0;
            _last = now;
            _times++;
            if (_times == 1) return DaribarStep.Raise;
            if (_times == 2) return DaribarStep.Lower;
            return _times <= 2 + MaxMinimizes ? DaribarStep.Minimize : DaribarStep.Raise;
        }
    }
}
