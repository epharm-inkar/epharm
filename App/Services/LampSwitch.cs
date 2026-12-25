using System;

namespace CustomerDisplay.Services
{
    /// <summary>
    /// When the customer lamp is switched (INK-738): once per request, one switch at a time, a minute between failed
    /// attempts, and after three failures in a row not until the next request.
    /// </summary>
    public sealed class LampSwitch
    {
        public const int MaxFailures = 3;
        public static readonly TimeSpan Retry = TimeSpan.FromMinutes(1);
        public static readonly TimeSpan OwnEcho = TimeSpan.FromMinutes(5);

        private DateTime? _due;
        private bool _running;
        private bool _askedWhileRunning;
        private int _failures;
        private DateTime? _lastEnd;

        /// <summary>
        /// The second monitor came back. A switch of ours may itself hide it for a moment: right after a switch this is
        /// not a reason for another one, otherwise the pharmacist's screen would blink without end.
        /// </summary>
        public void AskAfterReturn(DateTime now, DateTime due)
        {
            if (_running || (_lastEnd != null && now - _lastEnd < OwnEcho)) return;
            Ask(due);
        }

        /// <summary>The till started or woke up.</summary>
        public void Ask(DateTime due)
        {
            _due = due;
            _failures = 0;
            _askedWhileRunning = _running;
        }

        public bool TryBegin(DateTime now)
        {
            if (_running || _due == null || now < _due) return false;
            _running = true;
            _askedWhileRunning = false;
            return true;
        }

        /// <summary>The switch was not made: a receipt was opened. The request stays.</summary>
        public void Postpone()
        {
            _running = false;
        }

        public void End(bool done, DateTime now)
        {
            _running = false;
            _lastEnd = now;
            if (_askedWhileRunning) return;
            if (done || ++_failures >= MaxFailures) _due = null;
            else _due = now + Retry;
        }
    }
}
