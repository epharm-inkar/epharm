using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

namespace CustomerDisplay.Services
{
    /// <summary>
    /// Which monitor is the main one, and how to give the role back to the pharmacist's panel (INK-738). «Расширить» on
    /// Титова 33б and Засядко 54 (27.12.2026) ended with «Главным стал другой экран», and the customer screen went dark again.
    /// Monitors are compared by model: Windows may give the same panel a new number at the end of its id.
    /// </summary>
    public static class MainScreenChoice
    {
        private const uint Attached = 1, Primary = 4;
        private const int PositionField = 0x20;
        private const int SaveLater = 0x00000001 | 0x10000000; // CDS_UPDATEREGISTRY | CDS_NORESET
        private const int SetPrimary = 0x10;

        /// <summary>MONITOR\CHR7511\{class}\0005: «CHR7511»; null when there is none.</summary>
        public static string? ModelOf(string? deviceId)
        {
            var parts = (deviceId ?? "").Split('\\');
            return parts.Length > 1 && parts[1].Length > 0 ? parts[1].ToUpperInvariant() : null;
        }

        /// <summary>
        /// The model that has to stay main. With «Повторяющийся» both monitors share one desktop, so only the known panel of
        /// the all-in-one tills can be told from the customer's; null: leave the layout alone.
        /// </summary>
        public static string? Expected(IReadOnlyList<string> modelsOnMain, bool repeated)
        {
            if (!repeated) return modelsOnMain.Count > 0 ? modelsOnMain[0] : null;
            foreach (var model in modelsOnMain)
                if (string.Equals(model, MainScreenRate.Panel, StringComparison.OrdinalIgnoreCase)) return model;
            return null;
        }

        /// <summary>Models of the monitors that show the main desktop.</summary>
        public static IReadOnlyList<string> OnMain()
        {
            foreach (var device in Devices())
                if (device.IsPrimary) return device.Models;
            return new string[0];
        }

        public static bool IsMain(string model)
        {
            foreach (var found in OnMain())
                if (string.Equals(found, model, StringComparison.OrdinalIgnoreCase)) return true;
            return false;
        }

        /// <summary>Makes the monitor main and keeps the places of the others next to it. Null: done.</summary>
        public static string? Make(string model)
        {
            var devices = Devices();
            var target = devices.Find(device => device.Models.Exists(found => string.Equals(found, model, StringComparison.OrdinalIgnoreCase)));
            if (target == null) return "монитор " + model + " не найден";
            if (target.IsPrimary) return null;
            MainScreenRate.DevMode origin;
            if (!MainScreenRate.Read(target.Name, MainScreenRate.CurrentMode, out origin)) return "место экрана не прочитано";
            devices.Remove(target);
            devices.Insert(0, target); // the new main one first, the others around it
            foreach (var device in devices)
            {
                MainScreenRate.DevMode mode;
                if (!MainScreenRate.Read(device.Name, MainScreenRate.CurrentMode, out mode)) return "место экрана не прочитано";
                mode.PositionX -= origin.PositionX;
                mode.PositionY -= origin.PositionY;
                mode.Fields = PositionField;
                var code = MainScreenRate.ChangeDisplaySettingsEx(device.Name, ref mode, IntPtr.Zero, SaveLater | (device == target ? SetPrimary : 0), IntPtr.Zero);
                if (code != 0) return "Windows не принял место экрана, код " + code;
            }
            var applied = ApplyAll(null, IntPtr.Zero, IntPtr.Zero, 0, IntPtr.Zero);
            return applied == 0 ? null : "Windows не сменил главный экран, код " + applied;
        }

        private static List<Device> Devices()
        {
            var found = new List<Device>();
            for (uint index = 0; index < 64; index++)
            {
                var adapter = NewDevice();
                if (!MainScreenRate.EnumDisplayDevices(null, index, ref adapter, 0)) break;
                if ((adapter.StateFlags & Attached) == 0) continue;
                var models = new List<string>();
                for (uint at = 0; at < 16; at++)
                {
                    var monitor = NewDevice();
                    if (!MainScreenRate.EnumDisplayDevices(adapter.DeviceName, at, ref monitor, 0)) break;
                    var model = ModelOf(monitor.DeviceId);
                    if ((monitor.StateFlags & Attached) != 0 && model != null) models.Add(model);
                }
                found.Add(new Device(adapter.DeviceName, (adapter.StateFlags & Primary) != 0, models));
            }
            return found;
        }

        private static MainScreenRate.DisplayDevice NewDevice()
        {
            var device = new MainScreenRate.DisplayDevice();
            device.Size = Marshal.SizeOf(typeof(MainScreenRate.DisplayDevice));
            return device;
        }

        private sealed class Device
        {
            public Device(string name, bool isPrimary, List<string> models) { Name = name; IsPrimary = isPrimary; Models = models; }
            public string Name { get; }
            public bool IsPrimary { get; }
            public List<string> Models { get; }
        }

        [DllImport("user32.dll", EntryPoint = "ChangeDisplaySettingsExW", CharSet = CharSet.Unicode)]
        private static extern int ApplyAll(string? device, IntPtr mode, IntPtr window, int flags, IntPtr data);
    }
}
