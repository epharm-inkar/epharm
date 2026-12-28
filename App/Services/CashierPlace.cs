using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace CustomerDisplay.Services
{
    /// <summary>
    /// The pharmacist's windows on the customer screen (INK-738). While «Расширить» is on its way Windows may make the
    /// customer screen the main one for a second and carry the open windows there; the main role comes back, the windows do
    /// not. ePharm follows the cash register, so the clips then cover the work screen: on 28.12.2026 Титова 33б and Засядко 54
    /// could not sell until a reboot. Here the windows are brought back.
    /// </summary>
    public static class CashierPlace
    {
        private const int ShowNormalNoActivate = 4, ShowMaximized = 3;
        private const uint NoSize = 0x0001, NoOrder = 0x0004, NoActivate = 0x0010, Async = 0x4000;
        private const int Cloaked = 14;

        /// <summary>
        /// The register stands on a customer panel of the all-in-one tills while their own work panel is the main screen: there
        /// nobody can work with it. On any other computer the pharmacist may keep it where she likes.
        /// </summary>
        public static bool IsLost(string? mainPanel, string? registerPanel)
        {
            return MainScreenRate.IsWorkPanel(mainPanel) && MainScreenBrightness.Proven(registerPanel);
        }

        /// <summary>
        /// Whose windows go back: everything the pharmacist had open. The desktop itself belongs to every monitor, and the
        /// windows made for customers stay where they are, also Стандарт-Н's own «CompatWindow», as large as the customer
        /// screen (Айнабулак-3 88): on the work screen it could cover the register.
        /// </summary>
        public static bool GoesBack(string? title, string? process, string? windowClass)
        {
            if (string.IsNullOrEmpty(process) || StandardNCustomerWindow.IsIt(title, process) || ForeignWindows.IsDaribar(title, process)) return false;
            if (title == "CompatWindow" && string.Equals(process, "zkassa", StringComparison.OrdinalIgnoreCase)) return false;
            switch (windowClass)
            {
                case "Progman": case "WorkerW": case "Shell_TrayWnd": case "Shell_SecondaryTrayWnd": return false;
                default: return true;
            }
        }

        /// <summary>Moves the windows of other programs from one screen to the other; returns how many were asked to move.</summary>
        public static int MoveBack(Area from, Area to)
        {
            var found = Standing(from, null);
            foreach (var window in found) Move(window, from, to);
            return found.Count;
        }

        /// <summary>
        /// Windows of the register one can see on this screen. Its first window may be an empty one that belongs to the whole
        /// program, so that one alone does not tell where the register stands.
        /// </summary>
        public static int RegisterWindows(Area on) { return Standing(on, "zkassa").Count; }

        private static List<IntPtr> Standing(Area from, string? only)
        {
            var found = new List<IntPtr>();
            var own = 0u;
            using (var current = Process.GetCurrentProcess()) own = (uint)current.Id;
            var visit = new EnumWindowsProc(delegate(IntPtr window, IntPtr data)
            {
                uint process;
                int cloaked;
                NativeRect rect;
                GetWindowThreadProcessId(window, out process);
                if (process == own || !IsWindowVisible(window) || IsIconic(window) || !GetWindowRect(window, out rect)) return true;
                if (DwmGetWindowAttribute(window, Cloaked, out cloaked, sizeof(int)) == 0 && cloaked != 0) return true;
                // The middle decides: a maximized window looks over the edge of the next screen by a few pixels.
                if (!from.Contains(rect.Left + (rect.Right - rect.Left) / 2, rect.Top + (rect.Bottom - rect.Top) / 2)) return true;
                var name = NameOf(process);
                if (only != null && (rect.Right <= rect.Left || !string.Equals(name, only, StringComparison.OrdinalIgnoreCase))) return true;
                if (GoesBack(TextOf(window), name, ClassOf(window))) found.Add(window);
                return true;
            });
            EnumWindows(visit, IntPtr.Zero);
            GC.KeepAlive(visit);
            return found;
        }

        /// <summary>Everything is posted: a Standard-N busy with its database must not freeze ePharm.</summary>
        private static void Move(IntPtr window, Area from, Area to)
        {
            NativeRect rect;
            if (!GetWindowRect(window, out rect)) return;
            if (IsZoomed(window))
            {
                // A maximized window belongs to its monitor: restored, carried over, maximized again.
                ShowWindowAsync(window, ShowNormalNoActivate);
                SetWindowPos(window, IntPtr.Zero, to.Left + 40, to.Top + 40, to.Width * 3 / 4, to.Height * 3 / 4, NoOrder | NoActivate | Async);
                ShowWindowAsync(window, ShowMaximized);
                return;
            }
            var width = rect.Right - rect.Left;
            var height = rect.Bottom - rect.Top;
            if (width >= from.Width - 12 && height >= from.Height - 80)
            {
                // Filled the small screen without being maximized: fills the work screen the same way.
                SetWindowPos(window, IntPtr.Zero, to.Left, to.Top, to.Width, to.Height - (from.Height - Math.Min(from.Height, height)), NoOrder | NoActivate | Async);
                return;
            }
            var place = Place(rect.Left, rect.Top, width, height, from, to);
            SetWindowPos(window, IntPtr.Zero, place.Left, place.Top, 0, 0, NoSize | NoOrder | NoActivate | Async);
        }

        /// <summary>The same distance from the corner, but never past the right or the lower edge.</summary>
        public static Area Place(int left, int top, int width, int height, Area from, Area to)
        {
            var x = Math.Max(0, Math.Min(left - from.Left, to.Width - width));
            var y = Math.Max(0, Math.Min(top - from.Top, to.Height - height));
            return new Area(to.Left + x, to.Top + y, width, height);
        }

        private static string TextOf(IntPtr window)
        {
            var text = new StringBuilder(200);
            GetWindowText(window, text, text.Capacity);
            return text.ToString();
        }

        private static string ClassOf(IntPtr window)
        {
            var text = new StringBuilder(200);
            GetClassName(window, text, text.Capacity);
            return text.ToString();
        }

        private static string? NameOf(uint process)
        {
            try { using (var owner = Process.GetProcessById((int)process)) return owner.ProcessName; }
            catch (ArgumentException) { return null; }
            catch (InvalidOperationException) { return null; }
        }

        /// <summary>A screen or a window in the units of Screen.Bounds.</summary>
        public struct Area
        {
            public Area(int left, int top, int width, int height) { Left = left; Top = top; Width = width; Height = height; }
            public int Left { get; }
            public int Top { get; }
            public int Width { get; }
            public int Height { get; }
            public bool Contains(int x, int y) { return x >= Left && x < Left + Width && y >= Top && y < Top + Height; }
        }

        private delegate bool EnumWindowsProc(IntPtr window, IntPtr data);

        [StructLayout(LayoutKind.Sequential)]
        private struct NativeRect { public int Left, Top, Right, Bottom; }

        [DllImport("user32.dll")] private static extern bool EnumWindows(EnumWindowsProc visit, IntPtr data);
        [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
        [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr window);
        [DllImport("user32.dll")] private static extern bool IsZoomed(IntPtr window);
        [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr window, out NativeRect rect);
        [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr window, StringBuilder text, int size);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr window, StringBuilder text, int size);
        [DllImport("user32.dll")] private static extern bool ShowWindowAsync(IntPtr window, int command);
        [DllImport("user32.dll", SetLastError = true)] private static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);
        [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(IntPtr window, int attribute, out int value, int size);
    }
}
