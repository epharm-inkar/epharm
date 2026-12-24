using System;
using System.Windows.Interop;
using System.Windows.Threading;
using CustomerDisplay.Services;
using Screen = System.Windows.Forms.Screen;

namespace CustomerDisplay;

/// <summary>
/// Keeps the clips on the customer screen while the till works (INK-738). Before 1.1.6 the screen was chosen once, at
/// start: a monitor that woke up later stayed without clips until the next start, and a window of another program
/// (Daribar's loyalty QR on Достык 248а) could lie above the clips for days.
/// </summary>
public partial class MainWindow
{
    private readonly DispatcherTimer _customerScreenGuard = new() { Interval = TimeSpan.FromSeconds(3) };
    private int _secondScreenTicks;
    private string? _lastCovering;
    private int _fillAttempts;

    private void StartCustomerScreenGuard()
    {
        if (ResolveScreenMode() != "prod" || _customerScreenGuard.IsEnabled) return;
        _customerScreenGuard.Tick += (_, _) =>
        {
            try { GuardCustomerScreen(); }
            catch (Exception error) { Log("Экран покупателя: проверка не удалась: " + error.Message); }
        };
        _customerScreenGuard.Start();
        Closed += (_, _) => _customerScreenGuard.Stop();
    }

    private void GuardCustomerScreen()
    {
        if (Screen.AllScreens.Length < 2)
        {
            _secondScreenTicks = 0;
            if (_customerHidden) return;
            // Windows moves the window to the pharmacist's monitor, over Стандарт-Н: hide it at once.
            ApplyScreenMode();
            _mediaPlayer?.SetPause(true);
            Log("Экран покупателя пропал: Windows видит один монитор.");
            return;
        }

        if (_customerHidden)
        {
            // Two ticks in a row: a monitor flickers in the list while Windows changes the layout.
            if (++_secondScreenTicks < 2) return;
            _customerHidden = false;
            _fillAttempts = 0;
            ApplyScreenMode();
            Show();
            StartScreenRoleReconciliation();
            if (_mediaPlayer == null) StartCustomerVideo();
            else _mediaPlayer.SetPause(false);
            Log("Экран покупателя появился: показываем ролики.");
            return;
        }

        FillCustomerScreen();
        KeepClipsOnTop();
    }

    private void FillCustomerScreen()
    {
        if (CustomerScreen == null || !IsVisible || _fillAttempts >= 5) return;
        var area = CustomerScreen.Bounds;
        var window = new WindowInteropHelper(this).Handle;
        if (ForeignWindows.Fills(window, area.Left, area.Top, area.Width, area.Height)) return;
        _fillAttempts++;
        WindowState = System.Windows.WindowState.Normal;
        ForeignWindows.Fill(window, area.Left, area.Top, area.Width, area.Height);
        Log($"Экран покупателя: окно занимало не весь экран {area.Width}x{area.Height}, " +
            (ForeignWindows.Fills(window, area.Left, area.Top, area.Width, area.Height) ? "исправлено." : "исправить не удалось."));
    }

    private void KeepClipsOnTop()
    {
        if (CustomerScreen == null || !IsVisible) return;
        var area = CustomerScreen.Bounds;
        var covering = ForeignWindows.Covering(area.Left, area.Top, area.Width, area.Height);
        if (covering == null) return;
        var raised = ForeignWindows.Raise(new WindowInteropHelper(this).Handle);
        if (covering == _lastCovering) return; // one line per program, not every three seconds
        _lastCovering = covering;
        Log($"Экран покупателя закрывало окно {covering}: {(raised ? "ролики снова сверху" : "поднять ролики не удалось")}.");
    }
}
