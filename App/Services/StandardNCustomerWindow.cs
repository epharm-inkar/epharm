using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace CustomerDisplay.Services
{
    /// <summary>
    /// Standard-N's own window «Дисплей покупателя» («Чек продажи») on tills where ePharm shows clips and the receipt
    /// (INK-738). It used to lie under the clips. When Windows rearranges the windows (a monitor changes its mode or
    /// drops out) it lands on the pharmacist's screen, over the cash register, and Standard-N remembers the place, so a
    /// reboot does not help (Талант 31Б/1, 24.12.2026). It is hidden, never closed: Standard-N keeps working with it.
    /// </summary>
    public static class StandardNCustomerWindow
    {
        public const string Title = "Дисплей покупателя";
        private const string ProcessName = "zkassa";
        private const int SwHide = 0;

        /// <summary>Both the exact title and the owner: a window of any other program is left alone.</summary>
        public static bool IsIt(string? title, string? processName)
        {
            return string.Equals((title ?? "").Trim(), Title, StringComparison.Ordinal)
                && string.Equals(processName, ProcessName, StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>Hides every visible copy; returns how many were hidden.</summary>
        public static int Hide()
        {
            var found = new List<IntPtr>();
            var visit = new EnumWindowsProc(delegate(IntPtr window, IntPtr data)
            {
                if (!IsWindowVisible(window)) return true;
                var title = new StringBuilder(64);
                GetWindowText(window, title, title.Capacity);
                if (!string.Equals(title.ToString().Trim(), Title, StringComparison.Ordinal)) return true;
                uint process;
                GetWindowThreadProcessId(window, out process);
                if (IsIt(title.ToString(), NameOf(process))) found.Add(window);
                return true;
            });
            EnumWindows(visit, IntPtr.Zero);
            GC.KeepAlive(visit);
            var hidden = 0;
            foreach (var window in found)
            {
                // Async: a Standard-N busy with its database must not freeze ePharm.
                ShowWindowAsync(window, SwHide);
                hidden++;
            }
            return hidden;
        }

        private static string? NameOf(uint process)
        {
            try { using (var owner = Process.GetProcessById((int)process)) return owner.ProcessName; }
            catch (ArgumentException) { return null; }
            catch (InvalidOperationException) { return null; }
        }

        private delegate bool EnumWindowsProc(IntPtr window, IntPtr data);

        [DllImport("user32.dll")] private static extern bool EnumWindows(EnumWindowsProc visit, IntPtr data);
        [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
        [DllImport("user32.dll")] private static extern bool ShowWindowAsync(IntPtr window, int command);
        [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr window, StringBuilder text, int size);
    }
}
