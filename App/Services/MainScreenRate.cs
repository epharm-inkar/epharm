using System;
using System.Runtime.InteropServices;

namespace CustomerDisplay.Services
{
    /// <summary>
    /// The lamp of the customer screen on the all-in-one tills (INK-738). With the pharmacist's panel at 59 Hz the lamp
    /// stays dark although Windows, AnyDesk and the diagnostics all see a working second monitor; at 60 Hz it glows.
    /// 24.12.2026: five dark tills of five stood at 59 Hz. On Талант 31Б/1 the screen lit up at 60, went dark after a
    /// reboot that brought 59 back, and the reboot is why the mode is saved here. Only the rate changes, never the size.
    /// </summary>
    public static class MainScreenRate
    {
        /// <summary>The pharmacist's panel of these tills. Other monitors are left alone: 59 Hz proves nothing there.</summary>
        public const string Panel = "CHR7511";
        public const int Dark = 59;
        public const int Lit = 60;

        private const int CurrentMode = -1;
        private const int ModeLimit = 1000;
        private const int SizeAndFrequency = 0x00080000 | 0x00100000 | 0x00400000;
        private const int UpdateRegistry = 1;
        private const int TestOnly = 2;
        private const int Successful = 0;

        /// <summary>Everything has to match, otherwise nothing is touched.</summary>
        public static bool Needed(string? panel, int frequency, bool canSixty)
        {
            return frequency == Dark && canSixty
                && (panel ?? "").IndexOf("\\" + Panel + "\\", StringComparison.OrdinalIgnoreCase) >= 0;
        }

        public static bool IsNeeded(string device)
        {
            DevMode now;
            return Read(device, CurrentMode, out now) && now.Frequency == Dark
                && Needed(PanelOf(device), now.Frequency, CanSixty(device, now));
        }

        /// <summary>Sets and saves 60 Hz with the same size. Returns what happened, for the journal.</summary>
        public static string Apply(string device, out bool done)
        {
            done = false;
            DevMode mode;
            if (!Read(device, CurrentMode, out mode)) return "режим экрана не прочитан";
            mode.Frequency = Lit;
            mode.Fields = SizeAndFrequency;
            var test = ChangeDisplaySettingsEx(device, ref mode, IntPtr.Zero, TestOnly, IntPtr.Zero);
            if (test != Successful) return "Windows не принимает " + Lit + " Гц, код " + test;
            var code = ChangeDisplaySettingsEx(device, ref mode, IntPtr.Zero, UpdateRegistry, IntPtr.Zero);
            DevMode after;
            done = code == Successful && Read(device, CurrentMode, out after) && after.Frequency == Lit;
            return done ? "поставлено и сохранено " + Lit + " Гц" : "поставить " + Lit + " Гц не удалось, код " + code;
        }

        private static bool CanSixty(string device, DevMode now)
        {
            DevMode mode;
            for (var index = 0; index < ModeLimit && Read(device, index, out mode); index++)
                if (mode.Width == now.Width && mode.Height == now.Height && mode.BitsPerPixel == now.BitsPerPixel && mode.Frequency == Lit)
                    return true;
            return false;
        }

        private static string? PanelOf(string device)
        {
            var monitor = new DisplayDevice();
            monitor.Size = Marshal.SizeOf(typeof(DisplayDevice));
            return EnumDisplayDevices(device, 0, ref monitor, 0) ? monitor.DeviceId : null;
        }

        private static bool Read(string device, int index, out DevMode mode)
        {
            mode = new DevMode();
            mode.Size = (short)Marshal.SizeOf(typeof(DevMode));
            return EnumDisplaySettings(device, index, ref mode);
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

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct DisplayDevice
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
        private static extern int ChangeDisplaySettingsEx(string device, ref DevMode mode, IntPtr window, int flags, IntPtr data);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern bool EnumDisplayDevices(string device, uint index, ref DisplayDevice result, uint flags);
    }
}
