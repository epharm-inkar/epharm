using System;
using System.Runtime.InteropServices;

namespace CustomerDisplay.Services
{
    /// <summary>
    /// The lamp of the customer screen on the all-in-one tills (INK-738). It often stays dark after the till is switched on,
    /// although Windows, AnyDesk and the diagnostics all see a working second monitor. What lights it is a change of the
    /// pharmacist's panel between 59 and 60 Hz, not the rate itself: on 25.12.2026 Ауелбекова 155 started at a saved 60 Hz
    /// and stayed dark until 60, 59, 60, while Таттимбета 10 started at 59 Hz with a lit screen. Only the rate changes,
    /// never the size.
    /// </summary>
    public static class MainScreenRate
    {
        /// <summary>The pharmacist's panel of these tills. Other monitors are left alone: 59 Hz proves nothing there.</summary>
        public const string Panel = "CHR7511";
        public const int Other = 59;
        public const int Usual = 60;

        internal const int CurrentMode = -1;
        private const int ModeLimit = 1000;
        private const int SizeAndFrequency = 0x00080000 | 0x00100000 | 0x00400000;
        private const int UpdateRegistry = 1;
        private const int TestOnly = 2;
        private const int Successful = 0;

        /// <summary>Everything has to match, otherwise nothing is touched: the known panel, at one of the two rates, and able to do the other.</summary>
        public static bool Switchable(string? panel, int frequency, bool canOther, bool canUsual)
        {
            return canOther && canUsual && (frequency == Other || frequency == Usual) && IsWorkPanel(panel);
        }

        /// <summary>The pharmacist's own panel of the all-in-one tills.</summary>
        public static bool IsWorkPanel(string? panel)
        {
            return (panel ?? "").IndexOf("\\" + Panel + "\\", StringComparison.OrdinalIgnoreCase) >= 0;
        }

        /// <summary>The rate now, or 0 when this monitor must not be touched.</summary>
        public static int SwitchableRate(string device)
        {
            DevMode now;
            if (!Read(device, CurrentMode, out now) || (now.Frequency != Other && now.Frequency != Usual)) return 0;
            return Switchable(PanelOf(device), now.Frequency, Can(device, now, Other), Can(device, now, Usual)) ? now.Frequency : 0;
        }

        /// <summary>Sets a rate with the same size; <paramref name="save"/> keeps it after a reboot. Null: done.</summary>
        public static string? Set(string device, int frequency, bool save)
        {
            DevMode mode;
            if (!Read(device, CurrentMode, out mode)) return "режим экрана не прочитан";
            mode.Frequency = frequency;
            mode.Fields = SizeAndFrequency;
            var test = ChangeDisplaySettingsEx(device, ref mode, IntPtr.Zero, TestOnly, IntPtr.Zero);
            if (test != Successful) return "Windows не принимает " + frequency + " Гц, код " + test;
            var code = ChangeDisplaySettingsEx(device, ref mode, IntPtr.Zero, save ? UpdateRegistry : 0, IntPtr.Zero);
            DevMode after;
            return code == Successful && Read(device, CurrentMode, out after) && after.Frequency == frequency
                ? null : "поставить " + frequency + " Гц не удалось, код " + code;
        }

        private static bool Can(string device, DevMode now, int frequency)
        {
            DevMode mode;
            for (var index = 0; index < ModeLimit && Read(device, index, out mode); index++)
                if (mode.Width == now.Width && mode.Height == now.Height && mode.BitsPerPixel == now.BitsPerPixel && mode.Frequency == frequency)
                    return true;
            return false;
        }

        /// <summary>The hardware id of the monitor, for example MONITOR\\CHR7511\\..., or null.</summary>
        public static string? PanelOf(string device)
        {
            var monitor = new DisplayDevice();
            monitor.Size = Marshal.SizeOf(typeof(DisplayDevice));
            return EnumDisplayDevices(device, 0, ref monitor, 0) ? monitor.DeviceId : null;
        }

        internal static bool Read(string device, int index, out DevMode mode)
        {
            mode = new DevMode();
            mode.Size = (short)Marshal.SizeOf(typeof(DevMode));
            return EnumDisplaySettings(device, index, ref mode);
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        internal struct DevMode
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

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        internal struct DisplayDevice
        {
            public int Size;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string DeviceName;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceString;
            public uint StateFlags;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceId;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceKey;
        }

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern bool EnumDisplaySettings(string device, int index, ref DevMode mode);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        internal static extern int ChangeDisplaySettingsEx(string device, ref DevMode mode, IntPtr window, int flags, IntPtr data);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        internal static extern bool EnumDisplayDevices(string? device, uint index, ref DisplayDevice result, uint flags);
    }
}
