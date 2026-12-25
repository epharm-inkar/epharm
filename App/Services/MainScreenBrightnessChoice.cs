using System;
using System.IO;
using System.Text.Json;

namespace CustomerDisplay.Services;

/// <summary>
/// The brightness HQ chose for this till (INK-738): the percent at which its pharmacist can work, used at every start
/// instead of the common one. No file or a broken one: the common value.
/// </summary>
internal static class MainScreenBrightnessChoice
{
    public static string DefaultPath => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Epharm", "main-brightness.json");

    public static int? Load(string path)
    {
        try
        {
            if (!File.Exists(path)) return null;
            using var doc = JsonDocument.Parse(File.ReadAllText(path));
            return doc.RootElement.TryGetProperty("percent", out var value) && value.TryGetInt32(out var percent) &&
                percent is >= 0 and <= 100 ? percent : null;
        }
        catch
        {
            // A broken file must never stop the till.
            return null;
        }
    }

    /// <summary>Throws when the file cannot be written: HQ has to know that the next start brings the old value back.</summary>
    public static void Save(string path, int percent)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        var temp = path + ".tmp";
        File.WriteAllText(temp, JsonSerializer.Serialize(new { percent, savedAt = DateTimeOffset.Now }));
        File.Move(temp, path, overwrite: true);
    }
}
