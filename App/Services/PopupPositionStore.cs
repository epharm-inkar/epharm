using System;
using System.IO;
using System.Text.Json;

namespace CustomerDisplay.Services;

/// <summary>
/// Where the pharmacist dragged the offer popup (owner 16.12.2026: «в следующий раз оно отображалось там, куда его
/// перетянули»): the gap between the popup's bottom-right corner and the screen's, in physical pixels, so the
/// popup keeps its corner when the screen or the popup height changes. No file: the bottom-right corner.
/// </summary>
internal static class PopupPositionStore
{
    public static string DefaultPath => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Epharm", "popup-position.json");

    public static PixelPoint? Load(string path)
    {
        try
        {
            if (!File.Exists(path)) return null;
            using var doc = JsonDocument.Parse(File.ReadAllText(path));
            var root = doc.RootElement;
            if (!root.TryGetProperty("right", out var right) || !root.TryGetProperty("bottom", out var bottom)) return null;
            if (!right.TryGetInt32(out var x) || !bottom.TryGetInt32(out var y)) return null;
            return x < 0 || y < 0 ? null : new PixelPoint(x, y);
        }
        catch
        {
            // A broken file must never stop the till: the popup simply opens in its default corner.
            return null;
        }
    }

    public static void Save(string path, PixelPoint offset, Action<string>? log = null)
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            var temp = path + ".tmp";
            File.WriteAllText(temp, JsonSerializer.Serialize(new { right = offset.X, bottom = offset.Y, savedAt = DateTimeOffset.Now }));
            if (File.Exists(path)) File.Delete(path);
            File.Move(temp, path);
        }
        catch (Exception ex)
        {
            log?.Invoke($"popup position not saved: {ex.Message}");
        }
    }
}
