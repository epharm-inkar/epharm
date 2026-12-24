using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;

namespace CustomerDisplay.Services
{
    /// <summary>
    /// Refresh rate of a monitor for «Диагностика» (INK-738): the 1366x768 customer panel works at 40 and at 60 Hz, and
    /// the lit and the dark tills have to be compared by it. Read-only: no mode is ever set.
    /// </summary>
    public static class DisplayModes
    {
        private const int Current = -1;
        private const int Saved = -2;
        private const int Limit = 1000;

        public static string Describe(string device)
        {
            var now = Read(device, Current);
            var all = new List<string>();
            for (var index = 0; index < Limit; index++)
            {
                var mode = Read(device, index);
                if (mode == null) break;
                all.Add(mode);
            }
            return Text(now, Read(device, Saved), all);
        }

        /// <summary>Only the rates of the current size are listed: the whole list is dozens of modes.</summary>
        public static string Text(string? now, string? saved, IEnumerable<string> all)
        {
            if (now == null) return "неизвестен";
            var size = now.Split('@')[0] + "@";
            var rates = all.Where(mode => mode.StartsWith(size, StringComparison.Ordinal))
                .Select(mode => mode.Substring(size.Length)).Distinct().ToArray();
            return now + " Гц; сохранён " + (saved == null ? "неизвестно" : saved + " Гц") +
                "; умеет " + (rates.Length == 0 ? "неизвестно" : string.Join(", ", rates) + " Гц");
        }

        private static string? Read(string device, int index)
        {
            var mode = new DevMode();
            mode.Size = (short)Marshal.SizeOf(typeof(DevMode));
            return EnumDisplaySettings(device, index, ref mode) ? mode.Width + "x" + mode.Height + "@" + mode.Frequency : null;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct DevMode
        {
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string DeviceName;
            public short SpecVersion, DriverVersion, Size, DriverExtra;
            public int Fields, PositionX, PositionY, Orientation, FixedOutput;
            public short Color, Duplex, YResolution, TrueType, Collate;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string FormName;
            public short LogPixels;
            public int BitsPerPixel, Width, Height, Flags, Frequency;
            public int IcmMethod, IcmIntent, MediaType, DitherType, Reserved1, Reserved2, PanningWidth, PanningHeight;
        }

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern bool EnumDisplaySettings(string device, int index, ref DevMode mode);
    }
}
