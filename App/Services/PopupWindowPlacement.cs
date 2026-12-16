using System;

namespace CustomerDisplay.Services;

internal readonly record struct PixelPoint(int X, int Y);

internal readonly record struct PixelRect(int Left, int Top, int Width, int Height)
{
    public int Right => Left + Width;
    public int Bottom => Top + Height;
}

internal readonly record struct PopupDipConstraints(double Width, double MaxHeight);

/// <summary>
/// Pure placement calculations for a WPF popup positioned through Win32. Screen.WorkingArea and
/// GetWindowRect are both physical pixels, which avoids mixing them with WPF device-independent
/// coordinates on 125-200% scaled cash-desk displays.
/// </summary>
internal static class PopupWindowPlacement
{
    public const int DefaultMarginPixels = 20;

    public static PopupDipConstraints ConstrainDipSize(
        PixelRect workArea,
        double dpiScaleX,
        double dpiScaleY,
        double desiredWidthDip,
        double desiredMaxHeightDip,
        int marginPixels = DefaultMarginPixels)
    {
        dpiScaleX = dpiScaleX > 0 ? dpiScaleX : 1;
        dpiScaleY = dpiScaleY > 0 ? dpiScaleY : 1;
        marginPixels = Math.Max(0, marginPixels);

        var availableWidthPixels = Math.Max(1, workArea.Width - marginPixels * 2);
        var availableHeightPixels = Math.Max(1, workArea.Height - marginPixels * 2);

        return new PopupDipConstraints(
            Math.Max(1, Math.Min(desiredWidthDip, availableWidthPixels / dpiScaleX)),
            Math.Max(1, Math.Min(desiredMaxHeightDip, availableHeightPixels / dpiScaleY)));
    }

    public static PixelPoint BottomRight(
        PixelRect workArea,
        int windowWidth,
        int windowHeight,
        int marginPixels = DefaultMarginPixels)
    {
        marginPixels = Math.Max(0, marginPixels);
        windowWidth = Math.Max(1, windowWidth);
        windowHeight = Math.Max(1, windowHeight);

        var x = workArea.Right - windowWidth - marginPixels;
        var y = workArea.Bottom - windowHeight - marginPixels;
        return new PixelPoint(Math.Max(workArea.Left, x), Math.Max(workArea.Top, y));
    }

    /// <summary>
    /// The popup's place: <paramref name="cornerOffset"/> pixels from the bottom-right corner of the work area
    /// (where the pharmacist dragged it), or the bottom-right corner with the default margin. Always fully on
    /// the screen, also after a smaller screen or a taller popup.
    /// </summary>
    public static PixelPoint FromCornerOffset(
        PixelRect workArea,
        int windowWidth,
        int windowHeight,
        PixelPoint? cornerOffset,
        int marginPixels = DefaultMarginPixels)
    {
        if (cornerOffset is not { } offset) return BottomRight(workArea, windowWidth, windowHeight, marginPixels);
        return Clamp(workArea, windowWidth, windowHeight,
            workArea.Right - Math.Max(1, windowWidth) - offset.X,
            workArea.Bottom - Math.Max(1, windowHeight) - offset.Y);
    }

    /// <summary>The gap between the window's bottom-right corner and the work area's, never negative.</summary>
    public static PixelPoint CornerOffset(PixelRect workArea, PixelRect window) =>
        new(Math.Max(0, workArea.Right - window.Right), Math.Max(0, workArea.Bottom - window.Bottom));

    /// <summary>Keeps a window of this size fully inside the work area (its top-left wins on a too small screen).</summary>
    public static PixelPoint Clamp(PixelRect workArea, int windowWidth, int windowHeight, int x, int y)
    {
        windowWidth = Math.Max(1, windowWidth);
        windowHeight = Math.Max(1, windowHeight);
        x = Math.Max(workArea.Left, Math.Min(x, workArea.Right - windowWidth));
        y = Math.Max(workArea.Top, Math.Min(y, workArea.Bottom - windowHeight));
        return new PixelPoint(x, y);
    }

    public static PixelPoint TopRight(
        PixelRect workArea,
        int windowWidth,
        int windowHeight,
        int marginPixels = DefaultMarginPixels)
    {
        marginPixels = Math.Max(0, marginPixels);
        windowWidth = Math.Max(1, windowWidth);
        windowHeight = Math.Max(1, windowHeight);

        var x = workArea.Right - windowWidth - marginPixels;
        var y = workArea.Top + marginPixels;
        return new PixelPoint(Math.Max(workArea.Left, x),
            Math.Min(y, Math.Max(workArea.Top, workArea.Bottom - windowHeight)));
    }

    public static bool IsFullyVisible(PixelRect window, PixelRect workArea) =>
        window.Width > 0 &&
        window.Height > 0 &&
        window.Left >= workArea.Left &&
        window.Top >= workArea.Top &&
        window.Right <= workArea.Right &&
        window.Bottom <= workArea.Bottom;

    public static PixelPoint[] ContentProbePoints(PixelRect window)
    {
        var x = window.Left + Math.Max(0, window.Width - 1) / 2;
        var height = Math.Max(0, window.Height - 1);
        return new[]
        {
            new PixelPoint(x, window.Top + height / 4),
            new PixelPoint(x, window.Top + height / 2),
            new PixelPoint(x, window.Top + height * 3 / 4),
        };
    }

    // WS_VISIBLE alone also describes minimized, cloaked or fully obscured windows.
    public static bool HasDisplayEvidence(
        PixelRect window,
        PixelRect workArea,
        bool rendered,
        double opacity,
        bool nativeVisible,
        bool minimized,
        bool cloaked,
        bool topmost,
        bool noActivate,
        bool contentExposed) =>
        rendered && opacity > 0.01 && nativeVisible && !minimized && !cloaked &&
        topmost && noActivate && contentExposed && IsFullyVisible(window, workArea);
}
