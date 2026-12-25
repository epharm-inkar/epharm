using System;
using System.Diagnostics;
using System.Globalization;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace CustomerDisplay.Services
{
    /// <summary>
    /// The brightness of the pharmacist's panel on the all-in-one tills (INK-738). The customer lamp hangs on it: on
    /// Кошкарбаева 48 (25.12.2026) the customer screen was dark at 90, 70 and 43%, stayed dark after 100% came back and was
    /// lit only by a rate switch at 100%. The power plan there kept 43% and brought it back, so the plan is changed too.
    /// Asked through PowerShell, because System.Management is not part of the .NET 10 build.
    /// </summary>
    public static class MainScreenBrightness
    {
        public const int Full = 100;
        private const int AnswerMs = 15000;

        /// <summary>«Display brightness» in the display group of a Windows power plan.</summary>
        private const string PlanSetting = "SCHEME_CURRENT SUB_VIDEO aded5e82-b909-4619-9949-f5d71dac0bcb";

        private static readonly string Script =
            "$b=Get-WmiObject -Namespace root/wmi -Class WmiMonitorBrightness | Where-Object { $_.InstanceName -like '*\\" + MainScreenRate.Panel + "\\*' } | Select-Object -First 1; " +
            "if($b){ $was=$b.CurrentBrightness; " +
            "$plan=[regex]::Matches(((powercfg /q " + PlanSetting + ") -join ' '),'0x[0-9a-f]{8}'); " + // the last two: on mains, on battery
            "if($plan.Count -ge 2 -and [Convert]::ToInt32($plan[$plan.Count-2].Value,16) -ne " + Full + "){ powercfg /setacvalueindex " + PlanSetting + " " + Full + "; powercfg /setactive SCHEME_CURRENT } " +
            "if($was -ne " + Full + "){ Get-WmiObject -Namespace root/wmi -Class WmiMonitorBrightnessMethods | " +
            "Where-Object { $_.InstanceName -eq $b.InstanceName } | ForEach-Object { $null=$_.WmiSetBrightness(1," + Full + ") } }; 'was='+$was }";

        /// <summary>Raises the panel to full brightness, now and in the power plan. The brightness it had, or null when the till has no such panel or did not answer.</summary>
        public static Task<int?> RaiseAsync()
        {
            return Task.Run(() =>
            {
                var start = new ProcessStartInfo("powershell.exe") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true };
                foreach (var argument in new[] { "-NoProfile", "-NonInteractive", "-Command", Script }) start.ArgumentList.Add(argument);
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

        public static int? Parse(string? answer)
        {
            var match = Regex.Match(answer ?? "", @"^was=(\d{1,3})\s*$", RegexOptions.Multiline);
            return match.Success ? int.Parse(match.Groups[1].Value, CultureInfo.InvariantCulture) : (int?)null;
        }
    }
}
