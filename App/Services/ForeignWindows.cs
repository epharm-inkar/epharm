using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

namespace CustomerDisplay.Services
{
    /// <summary>
    /// Windows of other programs on the customer screen (INK-738). «Topmost» alone does not keep the clips visible:
    /// another topmost window that came later lies above them, and customers see it instead of the clips.
    /// Reads and raises; no foreign window is ever closed. One is put away: Daribar's loyalty window, see <see cref="IsDaribar"/>.
    /// </summary>
    public static class ForeignWindows
    {
        private static readonly IntPtr HwndTop = IntPtr.Zero;
        private static readonly IntPtr HwndTopmost = new IntPtr(-1);
        private static readonly IntPtr HwndNotTopmost = new IntPtr(-2);
        private static readonly IntPtr HwndBottom = new IntPtr(1);
        private const uint Async = 0x4000; // SWP_ASYNCWINDOWPOS: a hung browser must not freeze ePharm
        private const int SwShowMinNoActive = 7;
        private const int GwlExStyle = -20;
        private const int WsExTopmost = 8;
        private const uint KeepPlace = 0x0001 | 0x0002 | 0x0010; // NOSIZE | NOMOVE | NOACTIVATE
        private const uint GaRoot = 2;
        private const int DwmwaCloaked = 14;
        private const uint QueryLimitedInformation = 0x1000;

        /// <summary>Middle and the middles of the four quarters: a small notice in a corner is not «covered».</summary>
        public static IReadOnlyList<KeyValuePair<int, int>> ProbePoints(int left, int top, int width, int height)
        {
            var points = new List<KeyValuePair<int, int>> { new KeyValuePair<int, int>(left + width / 2, top + height / 2) };
            foreach (var x in new[] { 1, 3 })
                foreach (var y in new[] { 1, 3 })
                    points.Add(new KeyValuePair<int, int>(left + width * x / 4, top + height * y / 4));
            return points;
        }

        /// <summary>The foreign window customers see instead of the clips, or null.</summary>
        public static Cover? Covering(int left, int top, int width, int height)
        {
            var own = (uint)CurrentProcessId();
            foreach (var point in ProbePoints(left, top, width, height))
            {
                var hit = WindowFromPoint(new NativePoint { X = point.Key, Y = point.Value });
                if (hit == IntPtr.Zero) continue;
                var root = GetAncestor(hit, GaRoot);
                uint process;
                GetWindowThreadProcessId(root, out process);
                if (process != 0 && process != own) return new Cover(root, TitleOf(root), ProcessName(process));
            }
            return null;
        }

        /// <summary>
        /// Daribar's loyalty page, opened as a browser app: the title is exactly «Daribar». A usual browser window with a
        /// Daribar tab («Daribar и еще 15 страниц — … Edge», Шернияза 51) is the pharmacist's work and is left alone.
        /// </summary>
        public static bool IsDaribar(string? title, string? process)
        {
            return string.Equals((title ?? "").Trim(), "Daribar", StringComparison.Ordinal)
                && (string.Equals(process, "msedge", StringComparison.OrdinalIgnoreCase)
                    || string.Equals(process, "chrome", StringComparison.OrdinalIgnoreCase));
        }

        /// <summary>
        /// Raises our window and looks again. Windows answers «done» also when the other window stays above (Достык 248а,
        /// 25-27.12.2026), so only the second look counts. A plain raise first, then out of the topmost group and back.
        /// </summary>
        public static Cover? RaiseAndLook(IntPtr window, int left, int top, int width, int height)
        {
            Raise(window);
            var cover = Covering(left, top, width, height);
            if (cover == null) return null;
            SetWindowPos(window, HwndNotTopmost, 0, 0, 0, 0, KeepPlace);
            Raise(window);
            return Covering(left, top, width, height);
        }

        /// <summary>Under all other windows, where it keeps working. The result is seen at the next look.</summary>
        public static void Lower(IntPtr window)
        {
            SetWindowPos(window, HwndNotTopmost, 0, 0, 0, 0, KeepPlace | Async);
            SetWindowPos(window, HwndBottom, 0, 0, 0, 0, KeepPlace | Async);
        }

        /// <summary>To the taskbar, from where the pharmacist can bring it back.</summary>
        public static void Minimize(IntPtr window) { ShowWindowAsync(window, SwShowMinNoActive); }

        /// <summary>Puts our window above every other topmost window without taking the focus from the pharmacist.</summary>
        public static bool Raise(IntPtr window)
        {
            return SetWindowPos(window, HwndTopmost, 0, 0, 0, 0, KeepPlace)
                && SetWindowPos(window, HwndTop, 0, 0, 0, 0, KeepPlace);
        }

        /// <summary>
        /// Fills the screen exactly. With different Windows scales on the two monitors (125% and 100%) a maximized WPF
        /// window covers only a part of the second one; the place is set in the same units Screen.Bounds uses.
        /// </summary>
        public static bool Fill(IntPtr window, int left, int top, int width, int height)
        {
            return SetWindowPos(window, HwndTopmost, left, top, width, height, 0x0010);
        }

        public static bool Fills(IntPtr window, int left, int top, int width, int height)
        {
            NativeRect rect;
            return GetWindowRect(window, out rect) && Matches(rect.Left, rect.Top, rect.Right, rect.Bottom, left, top, width, height);
        }

        /// <summary>A few pixels are rounding between the scales, or the invisible frame of a maximized window.</summary>
        public static bool Matches(int windowLeft, int windowTop, int windowRight, int windowBottom, int left, int top, int width, int height)
        {
            const int tolerance = 12;
            return Math.Abs(windowLeft - left) <= tolerance && Math.Abs(windowTop - top) <= tolerance
                && Math.Abs(windowRight - left - width) <= tolerance && Math.Abs(windowBottom - top - height) <= tolerance;
        }

        /// <summary>
        /// For «Диагностика»: whose windows are on the customer screen, from the top one down, and where the program lies.
        /// <paramref name="clips"/> is our window: what stands before it covers the clips.
        /// </summary>
        public static string Describe(IntPtr clips, int left, int top, int width, int height)
        {
            var report = new StringBuilder();
            var own = (uint)CurrentProcessId();
            EnumWindowsProc visit = delegate(IntPtr window, IntPtr data)
            {
                uint process;
                GetWindowThreadProcessId(window, out process);
                NativeRect rect;
                int cloaked;
                if (window == clips) report.AppendLine("  --- окно ePharm с роликами" + TopmostText(window));
                if (process == own || !IsWindowVisible(window) || IsIconic(window) || !GetWindowRect(window, out rect)) return true;
                if (DwmGetWindowAttribute(window, DwmwaCloaked, out cloaked, sizeof(int)) == 0 && cloaked != 0) return true;
                var overlapWidth = Math.Min(rect.Right, left + width) - Math.Max(rect.Left, left);
                var overlapHeight = Math.Min(rect.Bottom, top + height) - Math.Max(rect.Top, top);
                if (overlapWidth < 50 || overlapHeight < 50) return true;
                report.AppendLine("  " + Name(window, process) + ", " + overlapWidth + "x" + overlapHeight + TopmostText(window) + "; " + Origin(process));
                return true;
            };
            EnumWindows(visit, IntPtr.Zero);
            GC.KeepAlive(visit);
            return report.Length == 0 ? "  нет" + Environment.NewLine : report.ToString();
        }

        /// <summary>For «Диагностика»: running programs with <paramref name="part"/> in the path or the name.</summary>
        public static string Programs(string part)
        {
            var report = new StringBuilder();
            foreach (var process in Process.GetProcesses())
            {
                using (process)
                {
                    string path;
                    try { path = PathOf((uint)process.Id); } catch { path = ""; }
                    if ((path + " " + process.ProcessName).IndexOf(part, StringComparison.OrdinalIgnoreCase) >= 0)
                        report.AppendLine("  " + process.ProcessName + "; " + Origin((uint)process.Id));
                }
            }
            return report.Length == 0 ? "  нет" + Environment.NewLine : report.ToString();
        }

        private static string TopmostText(IntPtr window)
        {
            return (GetWindowLong(window, GwlExStyle) & WsExTopmost) != 0 ? ", поверх всех" : "";
        }

        private static string Name(IntPtr window, uint process)
        {
            return "«" + TitleOf(window) + "» (" + ProcessName(process) + ")";
        }

        private static string TitleOf(IntPtr window)
        {
            var title = new StringBuilder(200);
            GetWindowText(window, title, title.Capacity);
            return title.ToString();
        }

        private static string ProcessName(uint process)
        {
            try { using (var owner = Process.GetProcessById((int)process)) return owner.ProcessName; }
            catch { return "?"; }
        }

        private static string Origin(uint process)
        {
            try
            {
                var path = PathOf(process);
                if (path.Length == 0) return "путь неизвестен";
                var version = FileVersionInfo.GetVersionInfo(path);
                return path + "; издатель " + (string.IsNullOrWhiteSpace(version.CompanyName) ? "не указан" : version.CompanyName) +
                    "; версия " + (version.FileVersion ?? "?") + "; файл от " + File.GetCreationTime(path).ToString("yyyy-MM-dd HH:mm");
            }
            catch (Exception error) { return "путь неизвестен: " + error.Message; }
        }

        private static string PathOf(uint process)
        {
            var handle = OpenProcess(QueryLimitedInformation, false, process);
            if (handle == IntPtr.Zero) return "";
            try
            {
                var path = new StringBuilder(1024);
                var size = (uint)path.Capacity;
                return QueryFullProcessImageName(handle, 0, path, ref size) ? path.ToString() : "";
            }
            finally { CloseHandle(handle); }
        }

        private static int CurrentProcessId()
        {
            using (var current = Process.GetCurrentProcess()) return current.Id;
        }

        public sealed class Cover
        {
            public Cover(IntPtr window, string title, string process) { Window = window; Title = title; Process = process; }
            public IntPtr Window { get; }
            public string Title { get; }
            public string Process { get; }
            public override string ToString() { return "«" + Title + "» (" + Process + ")"; }
        }

        private delegate bool EnumWindowsProc(IntPtr window, IntPtr data);

        [StructLayout(LayoutKind.Sequential)]
        private struct NativePoint { public int X; public int Y; }

        [StructLayout(LayoutKind.Sequential)]
        private struct NativeRect { public int Left, Top, Right, Bottom; }

        [DllImport("user32.dll")] private static extern bool EnumWindows(EnumWindowsProc visit, IntPtr data);
        [DllImport("user32.dll")] private static extern IntPtr WindowFromPoint(NativePoint point);
        [DllImport("user32.dll")] private static extern IntPtr GetAncestor(IntPtr window, uint flags);
        [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
        [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
        [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr window);
        [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr window, out NativeRect rect);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr window, StringBuilder text, int size);
        [DllImport("user32.dll", SetLastError = true)] private static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);
        [DllImport("user32.dll")] private static extern bool ShowWindowAsync(IntPtr window, int command);
        [DllImport("user32.dll")] private static extern int GetWindowLong(IntPtr window, int index);
        [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(IntPtr window, int attribute, out int value, int size);
        [DllImport("kernel32.dll", SetLastError = true)] private static extern IntPtr OpenProcess(uint access, bool inherit, uint process);
        [DllImport("kernel32.dll")] private static extern bool CloseHandle(IntPtr handle);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] private static extern bool QueryFullProcessImageName(IntPtr process, uint flags, StringBuilder path, ref uint size);
    }
}
