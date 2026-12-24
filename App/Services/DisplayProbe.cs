using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32;

namespace CustomerDisplay.Services
{
    /// <summary>
    /// What the monitors themselves answer (INK-738). Windows lists a monitor by its EDID, and the EDID is readable
    /// even when the panel has no power or is switched off: «2 monitors» never meant that the customer screen glows.
    /// Here the board of every monitor is asked over DDC/CI for its power mode and brightness. Read-only: nothing is
    /// ever set. A board without DDC/CI does not answer either, so compare with a till whose screen surely works.
    /// Only for the «Диагностика» command: a DDC/CI request takes tens of milliseconds, call it off the UI thread.
    /// </summary>
    public static class DisplayProbe
    {
        private const byte VcpBrightness = 0x10;
        private const byte VcpPowerMode = 0xD6;

        public static string Describe()
        {
            var report = new StringBuilder();
            report.AppendLine("Windows работает без перезагрузки: " + Uptime());
            report.AppendLine("Гасить экран при простое: " + DisplayTimeout());
            report.AppendLine("Быстрый запуск Windows: " + FastStartup());
            report.AppendLine();
            MonitorEnumProc visit = delegate(IntPtr monitor, IntPtr hdc, IntPtr rect, IntPtr data)
            {
                try { DescribeMonitor(monitor, report); }
                catch (Exception error) { report.AppendLine("  не удалось опросить: " + error.Message); }
                return true;
            };
            if (!EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, visit, IntPtr.Zero))
                report.AppendLine("Windows не отдала список мониторов.");
            GC.KeepAlive(visit);
            report.AppendLine("Яркость встроенных экранов (Windows):").Append(BuiltInBrightness());
            return report.ToString();
        }

        /// <summary>
        /// Built-in panels never answer over DDC/CI: their brightness is asked from Windows. 0 is a dark screen with a
        /// picture on it. PowerShell, because System.Management is not part of the .NET 10 build.
        /// </summary>
        private static string BuiltInBrightness()
        {
            try
            {
                var start = new ProcessStartInfo("powershell.exe",
                    "-NoProfile -NonInteractive -Command \"Get-WmiObject -Namespace root/wmi -Class WmiMonitorBrightness | ForEach-Object { '  ' + $_.InstanceName + ': ' + $_.CurrentBrightness + '%, active ' + $_.Active }\"")
                { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true };
                using (var process = Process.Start(start))
                {
                    if (process == null) return "  не удалось спросить" + Environment.NewLine;
                    var answer = process.StandardOutput.ReadToEndAsync();
                    if (!process.WaitForExit(12000))
                    {
                        process.Kill();
                        return "  Windows не ответила" + Environment.NewLine;
                    }
                    return answer.Result.Trim().Length == 0 ? "  не управляется" + Environment.NewLine : "  " + answer.Result.Trim() + Environment.NewLine;
                }
            }
            catch (Exception error) { return "  не удалось спросить: " + error.Message + Environment.NewLine; }
        }

        private static void DescribeMonitor(IntPtr monitor, StringBuilder report)
        {
            var info = new MonitorInfoEx();
            info.Size = Marshal.SizeOf(typeof(MonitorInfoEx));
            if (!GetMonitorInfo(monitor, ref info))
            {
                report.AppendLine("Монитор без описания");
                return;
            }
            report.AppendLine(info.DeviceName + " " + (info.Right - info.Left) + "x" + (info.Bottom - info.Top) +
                ((info.Flags & 1) != 0 ? " (основной)" : ""));
            report.AppendLine("  режим: " + DisplayModes.Describe(info.DeviceName));

            var device = new DisplayDevice();
            device.Size = Marshal.SizeOf(typeof(DisplayDevice));
            if (EnumDisplayDevices(info.DeviceName, 0, ref device, 0))
                report.AppendLine("  модель: " + device.DeviceString + "; " + device.DeviceId);

            uint count;
            if (!GetNumberOfPhysicalMonitorsFromHMONITOR(monitor, out count) || count == 0)
            {
                report.AppendLine("  плата экрана: недоступна");
                return;
            }
            var panels = new PhysicalMonitor[count];
            if (!GetPhysicalMonitorsFromHMONITOR(monitor, count, panels))
            {
                report.AppendLine("  плата экрана: недоступна");
                return;
            }
            try
            {
                foreach (var panel in panels)
                {
                    report.AppendLine("  плата экрана: питание " + PowerText(ReadVcp(panel.Handle, VcpPowerMode)) +
                        "; яркость " + ValueText(ReadVcp(panel.Handle, VcpBrightness)));
                }
            }
            finally
            {
                DestroyPhysicalMonitors(count, panels);
            }
        }

        /// <summary>The current value, or -1 when the board did not answer. The bus is slow: one retry.</summary>
        private static int ReadVcp(IntPtr panel, byte code)
        {
            for (var attempt = 0; attempt < 2; attempt++)
            {
                uint type, current, maximum;
                if (GetVCPFeatureAndVCPFeatureReply(panel, code, out type, out current, out maximum)) return (int)current;
            }
            return -1;
        }

        /// <summary>VESA MCCS, code D6: 1 on, 2 standby, 3 suspend, 4 off, 5 switched off by its button.</summary>
        public static string PowerText(int value)
        {
            switch (value < 0 ? -1 : value & 0xFF)
            {
                case -1: return "не отвечает";
                case 1: return "включён";
                case 2: return "ждёт сигнал (2)";
                case 3: return "спит (3)";
                case 4: return "выключен (4)";
                case 5: return "выключен кнопкой (5)";
                default: return "неизвестно (" + (value & 0xFF) + ")";
            }
        }

        public static string ValueText(int value)
        {
            return value < 0 ? "не отвечает" : value.ToString();
        }

        private static string Uptime()
        {
            var span = TimeSpan.FromMilliseconds(GetTickCount64());
            return (int)span.TotalDays + " д " + span.Hours + " ч";
        }

        private static string DisplayTimeout()
        {
            var scheme = IntPtr.Zero;
            try
            {
                if (PowerGetActiveScheme(IntPtr.Zero, out scheme) != 0) return "неизвестно";
                var video = new Guid("7516b95f-f776-4464-8c53-06167f40cc99");
                var idle = new Guid("3c0bc021-c8a8-4e07-a973-6b14cbcb2b7e");
                uint seconds;
                if (PowerReadACValueIndex(IntPtr.Zero, scheme, ref video, ref idle, out seconds) != 0) return "неизвестно";
                return seconds == 0 ? "никогда" : "через " + seconds / 60 + " мин";
            }
            catch (Exception error) { return "неизвестно: " + error.Message; }
            finally { if (scheme != IntPtr.Zero) LocalFree(scheme); }
        }

        private static string FastStartup()
        {
            try
            {
                using (var key = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Control\Session Manager\Power"))
                {
                    var value = key == null ? null : key.GetValue("HiberbootEnabled");
                    return value is int ? ((int)value == 1 ? "включён" : "выключен") : "неизвестно";
                }
            }
            catch (Exception error) { return "неизвестно: " + error.Message; }
        }

        private delegate bool MonitorEnumProc(IntPtr monitor, IntPtr hdc, IntPtr rect, IntPtr data);

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct MonitorInfoEx
        {
            public int Size;
            public int Left, Top, Right, Bottom;
            public int WorkLeft, WorkTop, WorkRight, WorkBottom;
            public uint Flags;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string DeviceName;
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

        [StructLayout(LayoutKind.Sequential, Pack = 1, CharSet = CharSet.Unicode)]
        private struct PhysicalMonitor
        {
            public IntPtr Handle;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string Description;
        }

        [DllImport("user32.dll")]
        private static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr clip, MonitorEnumProc callback, IntPtr data);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfoEx info);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern bool EnumDisplayDevices(string device, uint index, ref DisplayDevice result, uint flags);

        [DllImport("dxva2.dll", SetLastError = true)]
        private static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr monitor, out uint count);

        [DllImport("dxva2.dll", SetLastError = true)]
        private static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr monitor, uint count, [Out] PhysicalMonitor[] panels);

        [DllImport("dxva2.dll", SetLastError = true)]
        private static extern bool DestroyPhysicalMonitors(uint count, [In] PhysicalMonitor[] panels);

        [DllImport("dxva2.dll", SetLastError = true)]
        private static extern bool GetVCPFeatureAndVCPFeatureReply(IntPtr panel, byte code, out uint type, out uint current, out uint maximum);

        [DllImport("kernel32.dll")]
        private static extern ulong GetTickCount64();

        [DllImport("kernel32.dll")]
        private static extern IntPtr LocalFree(IntPtr memory);

        [DllImport("powrprof.dll")]
        private static extern uint PowerGetActiveScheme(IntPtr root, out IntPtr scheme);

        [DllImport("powrprof.dll")]
        private static extern uint PowerReadACValueIndex(IntPtr root, IntPtr scheme, ref Guid subgroup, ref Guid setting, out uint value);
    }
}
