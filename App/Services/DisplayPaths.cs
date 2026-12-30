using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;

namespace CustomerDisplay.Services
{
    /// <summary>
    /// Monitors the video card sees, also those Windows does not use (INK-738). With «Только экран компьютера» (Win+P)
    /// the customer screen is connected and dark, and Screen.AllScreens has one monitor: only this list tells that case
    /// from a till that has no customer screen. Only the three «Win+P» methods change anything.
    /// </summary>
    public static class DisplayPaths
    {
        private const uint AllPaths = 1, CurrentTopology = 4;
        private const uint TopologyInternal = 1, TopologyClone = 2, TopologyExtend = 4, Apply = 0x80; // SDC_*
        private const int PathSize = 72, ModeSize = 64, NameSize = 420;

        public static string Describe()
        {
            var report = new StringBuilder();
            uint topology;
            byte[] ignored;
            report.AppendLine("Режим экранов Windows: " + (Query(CurrentTopology, out ignored, out topology) ? TopologyText(topology) : "неизвестно"));
            report.AppendLine("Подключённые мониторы по данным видеокарты:");
            byte[] paths;
            if (!Query(AllPaths, out paths, out topology))
            {
                report.AppendLine("  видеокарта не ответила");
                return report.ToString();
            }
            foreach (var target in Connected(paths))
                report.AppendLine("  " + NameOf(target) + ", " + CableText(target.Technology) + ": " + (target.Active ? "используется" : "ПОДКЛЮЧЁН, НО ВЫКЛЮЧЕН В WINDOWS"));
            return report.ToString();
        }

        /// <summary>One monitor works and another is connected but off: the only layout HQ may change from afar.</summary>
        public static bool SecondIsOff(IReadOnlyList<Target> targets)
        {
            var active = 0;
            foreach (var target in targets) if (target.Active) active++;
            return active == 1 && targets.Count > 1;
        }

        /// <summary>The same from the video card; null when it did not answer.</summary>
        public static bool? SecondIsOff()
        {
            byte[] paths;
            uint topology;
            return Query(AllPaths, out paths, out topology) ? SecondIsOff(Connected(paths)) : (bool?)null;
        }

        /// <summary>
        /// «Повторяющийся» of Win+P: the customer sees the pharmacist's work screen instead of the clips, and Windows counts
        /// one monitor (Гагарина 137).
        /// </summary>
        public static bool IsRepeated()
        {
            byte[] ignored;
            uint topology;
            return Query(CurrentTopology, out ignored, out topology) && topology == TopologyClone;
        }

        /// <summary>«Расширить» of Win+P. 0 or the Windows error.</summary>
        public static int Extend() { return SetDisplayConfig(0, IntPtr.Zero, 0, IntPtr.Zero, Apply | TopologyExtend); }

        /// <summary>«Только экран компьютера» of Win+P: the way back.</summary>
        public static int ComputerOnly() { return SetDisplayConfig(0, IntPtr.Zero, 0, IntPtr.Zero, Apply | TopologyInternal); }

        /// <summary>«Повторяющийся» of Win+P: the way back for a till that had it.</summary>
        public static int Repeat() { return SetDisplayConfig(0, IntPtr.Zero, 0, IntPtr.Zero, Apply | TopologyClone); }

        /// <summary>DISPLAYCONFIG_TOPOLOGY_ID: how the desktop is laid out over the monitors.</summary>
        public static string TopologyText(uint topology)
        {
            switch (topology)
            {
                case 1: return "только экран компьютера";
                case 2: return "повторяющийся";
                case 4: return "расширить";
                case 8: return "только второй экран";
                default: return "неизвестно (" + topology + ")";
            }
        }

        /// <summary>DISPLAYCONFIG_VIDEO_OUTPUT_TECHNOLOGY: a built-in panel has its light driven by the computer, not by itself.</summary>
        public static string CableText(uint technology)
        {
            switch (technology)
            {
                case 0: return "VGA";
                case 4: return "DVI";
                case 5: return "HDMI";
                case 6: return "встроенный LVDS";
                case 10: return "DisplayPort";
                case 11: return "встроенный eDP";
                case 0x80000000: return "встроенный";
                default: return "разъём " + technology;
            }
        }

        /// <summary>One line per connected monitor. The API repeats a monitor once per possible source: any active path wins.</summary>
        public static IReadOnlyList<Target> Connected(byte[] paths)
        {
            var order = new List<string>();
            var found = new Dictionary<string, Target>();
            for (var at = 0; at + PathSize <= paths.Length; at += PathSize)
            {
                if (BitConverter.ToInt32(paths, at + 60) == 0) continue; // targetAvailable
                var target = new Target(
                    BitConverter.ToInt64(paths, at + 20), BitConverter.ToUInt32(paths, at + 28),
                    (BitConverter.ToUInt32(paths, at + 68) & 1) != 0, BitConverter.ToUInt32(paths, at + 36));
                var key = target.Adapter + ":" + target.Id;
                Target known;
                if (!found.TryGetValue(key, out known)) order.Add(key);
                else if (known.Active) continue;
                found[key] = target;
            }
            return order.ConvertAll(key => found[key]);
        }

        private static bool Query(uint flags, out byte[] paths, out uint topology)
        {
            paths = new byte[0];
            topology = 0;
            for (var attempt = 0; attempt < 3; attempt++) // the layout may change between the two calls
            {
                uint pathCount, modeCount;
                if (GetDisplayConfigBufferSizes(flags, out pathCount, out modeCount) != 0) return false;
                var buffer = new byte[pathCount * PathSize];
                var modes = new byte[Math.Max(1, modeCount) * ModeSize];
                var result = flags == CurrentTopology
                    ? QueryDisplayConfigTopology(flags, ref pathCount, buffer, ref modeCount, modes, out topology)
                    : QueryDisplayConfig(flags, ref pathCount, buffer, ref modeCount, modes, IntPtr.Zero);
                if (result == 122) continue; // ERROR_INSUFFICIENT_BUFFER
                if (result != 0) return false;
                Array.Resize(ref buffer, (int)pathCount * PathSize);
                paths = buffer;
                return true;
            }
            return false;
        }

        /// <summary>Models of all connected monitors, used or not, written as MONITOR\\CHR7511\\.</summary>
        public static IReadOnlyList<string> ConnectedPanels()
        {
            byte[] paths;
            uint topology;
            var panels = new List<string>();
            if (!Query(AllPaths, out paths, out topology)) return panels;
            foreach (var target in Connected(paths)) panels.Add("MONITOR\\" + NameOf(target).Split(' ').Last() + "\\");
            return panels;
        }

        private static string NameOf(Target target)
        {
            var request = new byte[NameSize];
            BitConverter.GetBytes(2).CopyTo(request, 0); // DISPLAYCONFIG_DEVICE_INFO_GET_TARGET_NAME
            BitConverter.GetBytes(NameSize).CopyTo(request, 4);
            BitConverter.GetBytes(target.Adapter).CopyTo(request, 8);
            BitConverter.GetBytes(target.Id).CopyTo(request, 16);
            if (DisplayConfigGetDeviceInfo(request) != 0) return "монитор " + target.Id;
            var name = Text(request, 36, 128);
            var path = Text(request, 164, 256).Split('#');
            return (name.Length == 0 ? "без имени" : name) + " " + (path.Length > 1 ? path[1] : "");
        }

        private static string Text(byte[] data, int at, int size)
        {
            var text = Encoding.Unicode.GetString(data, at, size);
            var end = text.IndexOf('\0');
            return end < 0 ? text : text.Substring(0, end);
        }

        public sealed class Target
        {
            public Target(long adapter, uint id, bool active, uint technology) { Adapter = adapter; Id = id; Active = active; Technology = technology; }
            public long Adapter { get; }
            public uint Id { get; }
            public bool Active { get; }
            public uint Technology { get; }
        }

        [DllImport("user32.dll")]
        private static extern int GetDisplayConfigBufferSizes(uint flags, out uint paths, out uint modes);

        [DllImport("user32.dll")]
        private static extern int QueryDisplayConfig(uint flags, ref uint pathCount, [Out] byte[] paths, ref uint modeCount, [Out] byte[] modes, IntPtr topology);

        [DllImport("user32.dll", EntryPoint = "QueryDisplayConfig")]
        private static extern int QueryDisplayConfigTopology(uint flags, ref uint pathCount, [Out] byte[] paths, ref uint modeCount, [Out] byte[] modes, out uint topology);

        [DllImport("user32.dll")]
        private static extern int SetDisplayConfig(uint pathCount, IntPtr paths, uint modeCount, IntPtr modes, uint flags);

        [DllImport("user32.dll")]
        private static extern int DisplayConfigGetDeviceInfo([In, Out] byte[] request);
    }
}
