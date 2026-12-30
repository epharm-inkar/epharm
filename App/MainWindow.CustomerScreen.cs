using System;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Interop;
using System.Windows.Threading;
using CustomerDisplay.Services;
using Microsoft.Win32;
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
    private readonly DaribarRetreat _daribar = new();
    private const int MaxRegisterMoves = 3;
    private static readonly TimeSpan RegisterMovePause = TimeSpan.FromSeconds(5);
    private int _registerMoves;
    private DateTime _lastRegisterMove;
    private bool _layoutChanging;
    private int _fillAttempts;
    private System.Drawing.Rectangle _filledArea;
    private readonly DispatcherTimer _standardNWindowGuard = new() { Interval = TimeSpan.FromMilliseconds(500) };
    private int _standardNWindowHides;
    private int _standardNWindowErrors;
    private static readonly TimeSpan LampSettle = TimeSpan.FromSeconds(30);
    private static readonly TimeSpan LampPause = TimeSpan.FromSeconds(3);
    private readonly LampSwitch _lamp = new();
    private readonly SecondScreenReturn _screenReturn = new(SecondScreenReturn.DefaultPath);

    private void StartCustomerScreenGuard()
    {
        if (ResolveScreenMode() != "prod" || _customerScreenGuard.IsEnabled) return;
        _customerScreenGuard.Tick += (_, _) =>
        {
            try { GuardCustomerScreen(); }
            catch (Exception error) { Log("Экран покупателя: проверка не удалась: " + error.Message); }
        };
        _lamp.Ask(DateTime.UtcNow + LampSettle);
        _customerScreenGuard.Start();
        // The till sleeps when nobody touches it, and the lamp may stay dark after it wakes up.
        PowerModeChangedEventHandler woke = (_, change) =>
        {
            if (change.Mode == PowerModes.Resume) Dispatcher.BeginInvoke(() => _lamp.Ask(DateTime.UtcNow + LampSettle));
        };
        SystemEvents.PowerModeChanged += woke;
        Closed += (_, _) =>
        {
            _customerScreenGuard.Stop();
            SystemEvents.PowerModeChanged -= woke;
        };

        _standardNWindowGuard.Tick += (_, _) =>
        {
            try { HideStandardNCustomerWindow(); }
            catch (Exception error)
            {
                // The check goes on: this window must never stay over the cash register. One line, not two a second.
                if (_standardNWindowErrors++ == 0) Log("Окно «Дисплей покупателя»: скрыть не удалось: " + error.Message);
            }
        };
        _standardNWindowGuard.Start();
        Closed += (_, _) => _standardNWindowGuard.Stop();
    }

    /// <summary>
    /// Only while our own receipt is on the customer screen: a till with one monitor keeps Standard-N as it is.
    /// Twice a second, because on the pharmacist's screen the window stops the sales.
    /// </summary>
    private void HideStandardNCustomerWindow()
    {
        if (_customerHidden || !IsVisible || CustomerScreen == null) return;
        if (StandardNCustomerWindow.Hide() == 0) return;
        _standardNWindowHides++;
        if (_standardNWindowHides <= 5 || _standardNWindowHides % 100 == 0)
            Log($"Окно Стандарт-Н «Дисплей покупателя» скрыто, раз с запуска: {_standardNWindowHides}.");
    }

    private void GuardCustomerScreen()
    {
        // While HQ's command changes the layout the main screen may be the wrong one for a second: no clips over Стандарт-Н.
        if (_layoutChanging) return;
        if (Screen.AllScreens.Length < 2)
        {
            _secondScreenTicks = 0;
            if (_customerHidden) { ReturnSecondScreen(); return; }
            // Windows moves the window to the pharmacist's monitor, over Стандарт-Н: hide it at once.
            ApplyScreenMode();
            _mediaPlayer?.SetPause(true);
            Log("Экран покупателя пропал: Windows видит один монитор.");
            return;
        }

        _screenReturn.SeenOn();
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
            _lamp.AskAfterReturn(DateTime.UtcNow, DateTime.UtcNow + LampSettle);
            Log("Экран покупателя появился: показываем ролики.");
            return;
        }

        LightCustomerScreen();
        FillCustomerScreen();
        KeepClipsOnTop();
    }

    /// <summary>
    /// The customer screen is there, but Win+P has it off or repeating the work screen: the till does what HQ's
    /// «second_screen» does, by itself. See <see cref="SecondScreenReturn"/> for when.
    /// </summary>
    private async void ReturnSecondScreen()
    {
        if (!_screenReturn.IsDue(DateTime.UtcNow, ReceiptItems.Count > 0 || _standardNDocumentId.HasValue)) return;
        // HQ's command may be changing the same screens, and it must not start in the middle of this one.
        if (Interlocked.Exchange(ref _commandRunning, 1) == 1) return;
        try
        {
            var repeated = DisplayPaths.IsRepeated();
            var fits = SecondScreenReturn.IsAllInOne(DisplayPaths.ConnectedPanels()) && (repeated || DisplayPaths.SecondIsOff() == true);
            if (!_screenReturn.Begin(DateTime.UtcNow, fits) || !fits) return;
            var error = await SwitchSecondScreenOnAsync(repeated);
            Log("Экран покупателя был " + (repeated ? "в режиме «Повторяющийся»" : "выключен в Windows") + ", касса включает его сама: " +
                (error ?? "готово") + ".");
        }
        catch (Exception failure) { Log("Экран покупателя: включить самой кассе не удалось: " + failure.Message); }
        finally { Interlocked.Exchange(ref _commandRunning, 0); }
    }

    /// <summary>
    /// Lights the customer lamp by switching the pharmacist's panel 60, 59, 60 Hz (see <see cref="MainScreenRate"/>). No
    /// signal tells whether the lamp glows, so it is done once after every start, wake-up and return of the monitor. The
    /// pharmacist's screen blinks, so never with a receipt open. Three failures and the till leaves the screen alone.
    /// </summary>
    private async void LightCustomerScreen()
    {
        try
        {
            if (CustomerScreen == null || !IsVisible || ReceiptItems.Count > 0 || _standardNDocumentId.HasValue) return;
            var main = Screen.PrimaryScreen;
            if (main == null || main.DeviceName == CustomerScreen.DeviceName || !_lamp.TryBegin(DateTime.UtcNow)) return;
            var rate = MainScreenRate.SwitchableRate(main.DeviceName);
            if (rate == 0) { _lamp.End(true, DateTime.UtcNow); return; }
            // Brightness first: the lamp follows it only at the rate switch.
            var percent = MainScreenBrightnessChoice.Load(MainScreenBrightnessChoice.DefaultPath) ??
                (MainScreenBrightness.Proven(MainScreenRate.PanelOf(CustomerScreen.DeviceName)) ? MainScreenBrightness.Both : (int?)null);
            if (percent.HasValue) await SetMainScreenBrightnessAsync(percent.Value);
            // The answer takes seconds: a receipt opened meanwhile puts the switch off for the next tick.
            if (ReceiptItems.Count > 0 || _standardNDocumentId.HasValue) { _lamp.Postpone(); return; }
            string? error = null;
            if (rate == MainScreenRate.Usual)
            {
                error = MainScreenRate.Set(main.DeviceName, MainScreenRate.Other, save: false);
                if (error == null) await Task.Delay(LampPause);
            }
            // Always back to the usual rate, also when the first step answered with an error.
            error = MainScreenRate.Set(main.DeviceName, MainScreenRate.Usual, save: true) ?? error;
            _lamp.End(error == null, DateTime.UtcNow);
            Log("Экран покупателя: зажигаем лампу сменой частоты главного экрана, было " + rate + " Гц, " +
                (error ?? "стало и сохранено " + MainScreenRate.Usual + " Гц") + ".");
            HideStandardNCustomerWindow();
        }
        catch (Exception failure)
        {
            _lamp.End(false, DateTime.UtcNow);
            Log("Экран покупателя: включить лампу не удалось: " + failure.Message);
        }
    }

    /// <summary>Only together with the switch of the lamp: in between the pharmacist is free to change the brightness.</summary>
    private async Task SetMainScreenBrightnessAsync(int percent)
    {
        try
        {
            var was = await MainScreenBrightness.SetAsync(percent);
            if (was.HasValue && was != percent)
                Log("Экран покупателя: яркость главного экрана была " + was + "%, поставлено " + percent + "%.");
        }
        catch (Exception error) { Log("Экран покупателя: яркость главного экрана не поставлена: " + error.Message); }
    }

    private void FillCustomerScreen()
    {
        if (CustomerScreen == null || !IsVisible) return;
        // Screen.Bounds is what the monitor had when it was chosen: after a mode change it has to be read again, or the
        // window stays as small as the mode the screen has already left (Алтынсарина 87, 24.12.2026).
        var chosen = CustomerScreen;
        CustomerScreen = Array.Find(Screen.AllScreens, screen => screen.DeviceName == chosen.DeviceName) ?? chosen;
        var area = CustomerScreen.Bounds;
        if (area != _filledArea) { _filledArea = area; _fillAttempts = 0; }
        if (_fillAttempts >= 5) return;
        var window = new WindowInteropHelper(this).Handle;
        if (ForeignWindows.Fills(window, area.Left, area.Top, area.Width, area.Height)) return;
        _fillAttempts++;
        WindowState = System.Windows.WindowState.Normal;
        ForeignWindows.Fill(window, area.Left, area.Top, area.Width, area.Height);
        Log($"Экран покупателя: окно занимало не весь экран {area.Width}x{area.Height}, " +
            (ForeignWindows.Fills(window, area.Left, area.Top, area.Width, area.Height) ? "исправлено." : "исправить не удалось."));
    }

    /// <summary>
    /// Any window is overtaken by raising the clips. Daribar's loyalty window comes back above them by itself, so it is put
    /// away step by step, see <see cref="DaribarRetreat"/>.
    /// </summary>
    private void KeepClipsOnTop()
    {
        if (CustomerScreen == null || !IsVisible) return;
        var area = CustomerScreen.Bounds;
        var cover = ForeignWindows.Covering(area.Left, area.Top, area.Width, area.Height);
        if (cover == null) return;
        var left = ForeignWindows.RaiseAndLook(new WindowInteropHelper(this).Handle, area.Left, area.Top, area.Width, area.Height);
        var outcome = left == null ? "ролики снова сверху" : "поднять ролики не удалось";
        var window = left ?? cover;
        if (ForeignWindows.IsDaribar(window.Title, window.Process))
        {
            switch (_daribar.Next(DateTime.UtcNow))
            {
                case DaribarStep.Lower:
                    ForeignWindows.Lower(window.Window);
                    outcome += ", окно вернулось само, убираем его вниз";
                    break;
                case DaribarStep.Minimize:
                    ForeignWindows.Minimize(window.Window);
                    outcome += ", окно вернулось само, сворачиваем, раз подряд: " + _daribar.Times;
                    break;
                default:
                    if (_daribar.Times > 1) outcome += ", окно каждый раз возвращается само";
                    break;
            }
        }
        var line = $"Экран покупателя закрывало окно {window}: {outcome}.";
        if (line == _lastCovering) return; // one line per program and outcome, not every three seconds
        _lastCovering = line;
        Log(line);
    }

    /// <summary>
    /// The screen the pharmacist works on. A register that Windows has carried to the customer panel is brought back, and the
    /// clips never go to the work panel. If it does not move, the customer screen is switched off: sales come first.
    /// </summary>
    private Screen WorkScreenOf(Screen register, ref string source)
    {
        var main = Screen.PrimaryScreen;
        if (main == null || main.DeviceName == register.DeviceName) { _registerMoves = 0; return register; }
        if (!CashierPlace.IsLost(MainScreenRate.PanelOf(main.DeviceName), MainScreenRate.PanelOf(register.DeviceName))) return register;
        source += "; касса стоит на экране покупателя, возвращаем на рабочий";
        var now = DateTime.UtcNow;
        if (_layoutChanging || now - _lastRegisterMove < RegisterMovePause) return main;
        _lastRegisterMove = now;
        if (_registerMoves++ < MaxRegisterMoves)
            Log($"Касса на экране покупателя {register.DeviceName}: возвращаем на рабочий {main.DeviceName}, окон {CashierPlace.MoveBack(AreaOf(register), AreaOf(main))}.");
        else if (_registerMoves == MaxRegisterMoves + 1)
        {
            _screenReturn.GiveUpToday(now);
            Log("Касса не вернулась на рабочий экран: выключаем экран покупателя, чтобы можно было продавать, код " + DisplayPaths.ComputerOnly() + ".");
        }
        return main;
    }

    private static CashierPlace.Area AreaOf(Screen screen) =>
        new(screen.Bounds.Left, screen.Bounds.Top, screen.Bounds.Width, screen.Bounds.Height);
}
