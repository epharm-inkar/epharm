using System;
using System.Diagnostics;
using System.Globalization;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace CustomerDisplay.Services
{
    /// <summary>
    /// The brightness of the pharmacist's panel on the all-in-one tills (INK-738). Its scale is upside down: the lower the
    /// percent, the brighter that panel, so pharmacists turn it down, and then the lamp of the customer screen stays dark.
    /// Таттимбета 10 (25.12.2026), each time with a rate switch after it: customer screen lit at 97 and 90%, dark at 75 and
    /// 60%; at 100% the pharmacist's screen was too dim to work with, at 90% she was fine. The power plan keeps its own
    /// value and brings it back, so it is changed too. Asked through PowerShell, because System.Management is not part of
    /// the .NET 10 build.
    /// </summary>
    public static class MainScreenBrightness
    {
        public const int Both = 90;
        /// <summary>The customer panels <see cref="Both"/> was tried on: Таттимбета 10 and Ауелбекова 155. Next to any other the brightness stays.</summary>
        private static readonly string[] CustomerPanels = { "BOE0C82", "AUO105C" };
        private const int AnswerMs = 15000;

        /// <summary>«Display brightness» in the display group of a Windows power plan.</summary>
        private const string PlanSetting = "SCHEME_CURRENT SUB_VIDEO aded5e82-b909-4619-9949-f5d71dac0bcb";

        private static string Script(int percent) =>
            "$b=Get-WmiObject -Namespace root/wmi -Class WmiMonitorBrightness | Where-Object { $_.InstanceName -like '*\\" + MainScreenRate.Panel + "\\*' } | Select-Object -First 1; " +
            "if($b){ $was=$b.CurrentBrightness; " +
            "$plan=[regex]::Matches(((powercfg /q " + PlanSetting + ") -join ' '),'0x[0-9a-f]{8}'); " + // the last two: on mains, on battery
            "if($plan.Count -ge 2 -and [Convert]::ToInt32($plan[$plan.Count-2].Value,16) -ne " + percent + "){ powercfg /setacvalueindex " + PlanSetting + " " + percent + "; powercfg /setactive SCHEME_CURRENT } " +
            "if($was -ne " + percent + "){ Get-WmiObject -Namespace root/wmi -Class WmiMonitorBrightnessMethods | " +
            "Where-Object { $_.InstanceName -eq $b.InstanceName } | ForEach-Object { $null=$_.WmiSetBrightness(1," + percent + ") } }; 'was='+$was }";

        /// <summary>Sets the brightness now and in the power plan. The brightness it had, or null when the till has no such panel or did not answer.</summary>
        public static Task<int?> SetAsync(int percent)
        {
            if (percent < 0 || percent > 100) throw new ArgumentOutOfRangeException(nameof(percent));
            return Task.Run(() =>
            {
                var start = new ProcessStartInfo("powershell.exe") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true };
                foreach (var argument in new[] { "-NoProfile", "-NonInteractive", "-Command", Script(percent) }) start.ArgumentList.Add(argument);
                using (var process = Process.Start(start))
                {
                    if (process == null) return null;
                    var answer = process.StandardOutput.ReadToEndAsync();
                    if (process.WaitForExit(AnswerMs)) return Parse(answer.Result);
                    process.Kill();
                    return null;
                }
            });
        }

        public static bool Proven(string? customerPanel)
        {
            return Array.Exists(CustomerPanels, panel => (customerPanel ?? "").IndexOf("\\" + panel + "\\", StringComparison.OrdinalIgnoreCase) >= 0);
        }

        public static int? Parse(string? answer)
        {
            var match = Regex.Match(answer ?? "", @"^was=(\d{1,3})\s*$", RegexOptions.Multiline);
            return match.Success ? int.Parse(match.Groups[1].Value, CultureInfo.InvariantCulture) : (int?)null;
        }
    }
}
