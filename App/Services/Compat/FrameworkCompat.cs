using System;
using System.IO;
using System.Linq;

namespace CustomerDisplay.Services.Compat;

/// <summary>
/// The till is also built for .NET Framework 4.8 (Windows 7, App.Win7). Where an API exists only on .NET 5+,
/// the .NET 10 build keeps calling it and the .NET Framework build gets the equivalent written out here.
/// </summary>
internal static class FrameworkCompat
{
    /// <summary>Same as Split(separators, RemoveEmptyEntries | TrimEntries): trimmed parts, empty ones dropped.</summary>
    public static string[] SplitTrimmed(string value, char[] separators) =>
#if NETFRAMEWORK
        value.Split(separators, StringSplitOptions.RemoveEmptyEntries).Select(part => part.Trim())
            .Where(part => part.Length > 0).ToArray();
#else
        value.Split(separators, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
#endif

    /// <summary>A directory that is a symbolic link or a junction (DirectoryInfo.LinkTarget != null on .NET 6+).</summary>
    public static bool IsLinkedDirectory(string path)
    {
#if NETFRAMEWORK
        var info = new DirectoryInfo(path);
        return info.Exists && (info.Attributes & FileAttributes.ReparsePoint) != 0;
#else
        return new DirectoryInfo(path).LinkTarget != null;
#endif
    }
}
