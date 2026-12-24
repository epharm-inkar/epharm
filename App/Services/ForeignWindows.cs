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
    /// Reads and raises only; no foreign window is ever moved, hidden or closed.
    /// </summary>
    public static class ForeignWindows
    {
        private static readonly IntPtr HwndTop = IntPtr.Zero;
        private static readonly IntPtr HwndTopmost = new IntPtr(-1);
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
        public static string? Covering(int left, int top, int width, int height)
        {
            var own = (uint)CurrentProcessId();
            foreach (var point in ProbePoints(left, top, width, height))
            {
                var hit = WindowFromPoint(new NativePoint { X = point.Key, Y = point.Value });
                if (hit == IntPtr.Zero) continue;
                var root = GetAncestor(hit, GaRoot);
                uint process;
                GetWindowThreadProcessId(root, out process);
                if (process != 0 && process != own) return Name(root, process);
            }
            return null;
        }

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

        /// <summary>For «Диагностика»: whose windows are on the customer screen and where the program lies.</summary>
        public static string Describe(int left, int top, int width, int height)
        {
            var report = new StringBuilder();
            var own = (uint)CurrentProcessId();
            EnumWindowsProc visit = delegate(IntPtr window, IntPtr data)
            {
                uint process;
                GetWindowThreadProcessId(window, out process);
                NativeRect rect;
                int cloaked;
                if (process == own || !IsWindowVisible(window) || IsIconic(window) || !GetWindowRect(window, out rect)) return true;
                if (DwmGetWindowAttribute(window, DwmwaCloaked, out cloaked, sizeof(int)) == 0 && cloaked != 0) return true;
                var overlapWidth = Math.Min(rect.Right, left + width) - Math.Max(rect.Left, left);
                var overlapHeight = Math.Min(rect.Bottom, top + height) - Math.Max(rect.Top, top);
                if (overlapWidth < 50 || overlapHeight < 50) return true;
                report.AppendLine("  " + Name(window, process) + ", " + overlapWidth + "x" + overlapHeight + "; " + Origin(process));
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

        private static string Name(IntPtr window, uint process)
        {
            var title = new StringBuilder(200);
            GetWindowText(window, title, title.Capacity);
            string name;
            try { using (var owner = Process.GetProcessById((int)process)) name = owner.ProcessName; }
            catch { name = "?"; }
            return "«" + title + "» (" + name + ")";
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
        [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(IntPtr window, int attribute, out int value, int size);
        [DllImport("kernel32.dll", SetLastError = true)] private static extern IntPtr OpenProcess(uint access, bool inherit, uint process);
        [DllImport("kernel32.dll")] private static extern bool CloseHandle(IntPtr handle);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] private static extern bool QueryFullProcessImageName(IntPtr process, uint flags, StringBuilder path, ref uint size);
    }
}
