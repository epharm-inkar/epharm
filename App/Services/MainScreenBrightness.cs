using System;
using System.Diagnostics;
using System.Globalization;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace CustomerDisplay.Services
{
    /// <summary>
    /// The brightness of the pharmacist's panel on the all-in-one tills (INK-738). The customer lamp hangs on it: on
    /// Кошкарбаева 48 (25.12.2026) the customer screen was dark at 90, 70 and 43% and lit by a rate switch at 100%, while
    /// the pharmacist's own screen became dimmer. Only read here. Asked through PowerShell, because System.Management is
    /// not part of the .NET 10 build.
    /// </summary>
    public static class MainScreenBrightness
    {
        public const int Full = 100;
        private const int AnswerMs = 15000;

        private static readonly string Script =
            "Get-WmiObject -Namespace root/wmi -Class WmiMonitorBrightness | Where-Object { $_.InstanceName -like '*\\" + MainScreenRate.Panel +
            "\\*' } | Select-Object -First 1 | ForEach-Object { 'now=' + $_.CurrentBrightness }";

        /// <summary>Percent, or null when the till has no such panel or did not answer.</summary>
        public static Task<int?> ReadAsync()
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
            var match = Regex.Match(answer ?? "", @"^now=(\d{1,3})\s*$", RegexOptions.Multiline);
            return match.Success ? int.Parse(match.Groups[1].Value, CultureInfo.InvariantCulture) : (int?)null;
        }
    }
}
