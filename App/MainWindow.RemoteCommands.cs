using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Threading;
using CustomerDisplay.Models.Posm;
using CustomerDisplay.Services;

namespace CustomerDisplay;

/// <summary>
/// Till management without AnyDesk (1.0.96, Grigoriy 25.11): HQ presses «Диагностика» or «Перезапуск» in the admin
/// («Все кассы»), sets the brightness of the pharmacist's screen (1.1.10, INK-738) or switches on the customer screen that is
/// off in Windows (1.1.11) or repeats her own (1.1.12); the till asks for a command about once a minute, does one of these four fixed actions and answers.
/// Nothing else can be asked: there is no «run anything». The pharmacist sees nothing.
/// </summary>
public partial class MainWindow
{
    private readonly DispatcherTimer _commandTimer = new();
    private int _commandRunning;

    private void InitRemoteCommands()
    {
        if (_epharm == null || _commandTimer.IsEnabled) return;
        _commandTimer.Interval = TimeSpan.FromSeconds(50 + Random.Shared.Next(0, 25));
        _commandTimer.Tick += async (_, _) => await PollRemoteCommandAsync();
        _commandTimer.Start();
        Closed += (_, _) => _commandTimer.Stop();
    }

    private async Task PollRemoteCommandAsync()
    {
        if (_epharm == null || Interlocked.Exchange(ref _commandRunning, 1) == 1) return;
        try
        {
            var command = await _epharm.NextCommandAsync();
            if (command == null) return;
            Log($"ePharm: команда из админки: {command.Action} ({command.Id})");
            switch (command.Action)
            {
                case "diagnostics":
                    await RunDiagnosticsAsync(command);
                    break;
                case "restart":
                    await RestartForCommandAsync(command);
                    break;
                case "brightness":
                    await SetBrightnessForCommandAsync(command);
                    break;
                case "second_screen":
                    await SwitchSecondScreenOnAsync(command);
                    break;
                default:
                    await _epharm.SendCommandResultAsync(command.Id, "failed", "Касса не знает такого действия: " + command.Action, null);
                    break;
            }
        }
        catch (Exception error)
        {
            Log("ePharm: команда из админки не выполнена: " + error.Message);
        }
        finally
        {
            Interlocked.Exchange(ref _commandRunning, 0);
        }
    }

    /// <summary>
    /// The brightness changes at once, also with a receipt open: the picture does not blink. The customer lamp takes it at
    /// the rate switch, which waits for the receipt to be closed.
    /// </summary>
    private async Task SetBrightnessForCommandAsync(TillCommandDto command)
    {
        if (command.Percent is not (>= 0 and <= 100))
        {
            await _epharm!.SendCommandResultAsync(command.Id, "failed", "Нужна яркость от 0 до 100%.", null);
            return;
        }
        var percent = command.Percent.Value;
        string? error = null;
        int? was = null;
        try
        {
            was = await MainScreenBrightness.SetAsync(percent);
            // Asked once more, so the answer is what Windows really has now.
            var now = was.HasValue ? await MainScreenBrightness.SetAsync(percent) : null;
            if (!was.HasValue) error = "Windows не отдаёт яркость главного экрана, ничего не изменено.";
            else if (now != percent) error = $"Яркость не изменилась: было {was}%, сейчас {(now.HasValue ? now + "%" : "неизвестно")}.";
            else
            {
                MainScreenBrightnessChoice.Save(MainScreenBrightnessChoice.DefaultPath, percent);
                _lamp.Ask(DateTime.UtcNow);
            }
        }
        catch (Exception failure) { error = "Яркость поставить или сохранить не удалось: " + failure.Message; }
        var answer = error ?? $"Яркость главного экрана была {was}%, стала {percent}% и останется такой после перезапуска.";
        Log("ePharm: " + answer);
        await _epharm!.SendCommandResultAsync(command.Id, error == null ? "done" : "failed", answer, null);
    }

    private static readonly TimeSpan ReceiptWait = TimeSpan.FromMinutes(5);
    private static readonly TimeSpan LayoutSettle = TimeSpan.FromSeconds(4);
    private static readonly TimeSpan LayoutStep = TimeSpan.FromSeconds(1);

    /// <summary>
    /// «Расширить» of Win+P for a till whose customer screen is off or repeats the pharmacist's one (INK-738). Both screens
    /// blink, so it waits for the receipt to be closed. The pharmacist's screen must stay the main one: when Windows chooses
    /// the other, the role is given back, and if that fails, the layout goes back as it was.
    /// The clips and the lamp are the work of <see cref="GuardCustomerScreen"/>: it sees the monitor appear.
    /// </summary>
    private async Task SwitchSecondScreenOnAsync(TillCommandDto command)
    {
        string? error;
        var repeated = false;
        try
        {
            repeated = DisplayPaths.IsRepeated();
            error = await SwitchSecondScreenOnAsync(repeated);
        }
        catch (Exception failure) { error = "Включить второй экран не удалось: " + failure.Message; }
        var answer = error ?? (repeated ? "Второй экран повторял рабочий, теперь на нём ролики («Расширить»)."
            : "Второй экран был выключен в Windows, теперь включён («Расширить»).");
        Log("ePharm: " + answer);
        await _epharm!.SendCommandResultAsync(command.Id, error == null ? "done" : "failed", answer, null);
    }

    /// <summary>Null when the screen is on, otherwise why not.</summary>
    private async Task<string?> SwitchSecondScreenOnAsync(bool repeated)
    {
        if (!repeated)
        {
            var off = DisplayPaths.SecondIsOff();
            if (off == null) return "Видеокарта не ответила, ничего не изменено.";
            if (off == false) return "Выключенного второго экрана нет, ничего не изменено.";
        }
        var deadline = DateTime.UtcNow + ReceiptWait;
        while (ReceiptItems.Count > 0 || _standardNDocumentId.HasValue)
        {
            if (DateTime.UtcNow >= deadline) return "Чек открыт дольше пяти минут, ничего не изменено. Повторите позже.";
            await Task.Delay(TimeSpan.FromSeconds(2));
        }
        var main = MainScreenChoice.Expected(MainScreenChoice.OnMain(), repeated);
        if (main == null) return "Не понять, какой экран рабочий, ничего не изменено.";
        _layoutChanging = true;
        try
        {
            var code = await Task.Run(DisplayPaths.Extend);
            if (code != 0) return "Windows не включил второй экран, ошибка " + code + ".";
            await Task.Delay(LayoutStep);
            string? choice = null;
            if (!MainScreenChoice.IsMain(main))
            {
                choice = await Task.Run(() => MainScreenChoice.Make(main));
                Log("ePharm: главным стал другой экран, возвращаем " + main + ": " + (choice ?? "готово") + ".");
            }
            await Task.Delay(LayoutSettle);
            if (!MainScreenChoice.IsMain(main))
                return "Главным стал другой экран (" + (choice ?? "Windows не удержал выбор") + "), " + await UndoLayoutAsync(repeated);
            if (!await BringWindowsBackAsync())
                return "Касса осталась на экране покупателя, " + await UndoLayoutAsync(repeated);
            return DisplayPaths.SecondIsOff() == false && !DisplayPaths.IsRepeated()
                ? null : "Windows принял команду, но второй экран не включился.";
        }
        finally { _layoutChanging = false; }
    }

    /// <summary>With one screen Windows carries every window back to it by itself.</summary>
    private static async Task<string> UndoLayoutAsync(bool repeated)
    {
        var back = await Task.Run(() => repeated ? DisplayPaths.Repeat() : DisplayPaths.ComputerOnly());
        return back == 0 ? "вернули как было." : "вернуть не удалось, ошибка " + back + ".";
    }

    /// <summary>
    /// A minute ago there was one desktop, so every window is the pharmacist's and belongs to the main screen. False: the
    /// register did not come back within five seconds.
    /// </summary>
    private async Task<bool> BringWindowsBackAsync()
    {
        for (var attempt = 0; attempt < 10; attempt++)
        {
            var main = System.Windows.Forms.Screen.PrimaryScreen;
            if (main == null) return false;
            if (attempt % 4 == 0)
            {
                var moved = 0;
                foreach (var other in System.Windows.Forms.Screen.AllScreens)
                    if (other.DeviceName != main.DeviceName) moved += CashierPlace.MoveBack(AreaOf(other), AreaOf(main));
                if (moved > 0) Log("ePharm: окон возвращено на рабочий экран: " + moved + ".");
            }
            await Task.Delay(TimeSpan.FromMilliseconds(500));
            var register = FindStandardNScreen(out _);
            if (register != null && register.DeviceName != main.DeviceName) continue;
            if (Array.TrueForAll(System.Windows.Forms.Screen.AllScreens, screen =>
                screen.DeviceName == main.DeviceName || CashierPlace.RegisterWindows(AreaOf(screen)) == 0)) return true;
        }
        return false;
    }

    private async Task RunDiagnosticsAsync(TillCommandDto command)
    {
        var customerScreen = CustomerScreenState();
        var entries = DiagnosticsEntries();
        entries.Add(new("screens.txt", Text: customerScreen + await ProbeDisplaysAsync()));
        if (CustomerScreenShot() is { } shot) entries.Add(new("customer-screen.jpg", Bytes: shot));
        byte[] zip;
        try
        {
            zip = await Task.Run(() => TillDiagnostics.Build(entries));
        }
        catch (Exception error)
        {
            await _epharm!.SendCommandResultAsync(command.Id, "failed", "Не удалось собрать диагностику: " + error.Message, null);
            return;
        }
        var sent = await _epharm!.SendCommandResultAsync(command.Id, "done", $"Диагностика собрана: {zip.Length / 1024} КБ.", zip);
        Log(sent ? "ePharm: диагностика отправлена в админку" : "ePharm: диагностику отправить не удалось");
    }

    /// <summary>What ePharm itself shows to customers: the window, its screen and the clip. Read on the UI thread.</summary>
    private string CustomerScreenState()
    {
        var state = new StringBuilder();
        try
        {
            state.AppendLine($"Окно покупателя: {(_customerHidden ? "скрыто: Windows видит один монитор" : IsVisible ? "показано" : "не показано")}, " +
                $"{WindowState}, экран {CustomerScreen?.DeviceName ?? "не выбран"}, режим {ResolveScreenMode()}");
            state.AppendLine($"Ролики: в списке {_videoSources.Count}, " +
                (_mediaPlayer == null ? "плеер не запущен" : $"играет: {(_mediaPlayer.IsPlaying ? "да" : "нет")}, позиция {_mediaPlayer.Time} мс, окон вывода {_mediaPlayer.VoutCount}"));
        }
        catch (Exception error) { state.AppendLine("Окно покупателя: не удалось прочитать: " + error.Message); }
        try
        {
            state.Append(DisplayPaths.Describe());
            if (!_customerHidden && CustomerScreen is { } screen)
                state.AppendLine("Чужие окна на экране покупателя:").Append(ForeignWindows.Describe(new System.Windows.Interop.WindowInteropHelper(this).Handle, screen.Bounds.Left, screen.Bounds.Top, screen.Bounds.Width, screen.Bounds.Height));
            state.AppendLine("Программы Daribar:").Append(ForeignWindows.Programs("daribar"));
        }
        catch (Exception error) { state.AppendLine("Окна и мониторы: не удалось прочитать: " + error.Message); }
        return state.ToString();
    }

    /// <summary>
    /// What Windows sends to the customer screen right now, 683 px wide: clips here and a dark panel in the pharmacy
    /// mean the panel, not ePharm. Only the screen turned to customers is taken, never the pharmacist's.
    /// </summary>
    private byte[]? CustomerScreenShot()
    {
        if (_customerHidden || CustomerScreen == null || System.Windows.Forms.Screen.AllScreens.Length < 2) return null;
        try
        {
            var area = CustomerScreen.Bounds;
            using var full = new System.Drawing.Bitmap(area.Width, area.Height);
            using (var graphics = System.Drawing.Graphics.FromImage(full))
                graphics.CopyFromScreen(area.Location, System.Drawing.Point.Empty, area.Size);
            using var small = new System.Drawing.Bitmap(full, new System.Drawing.Size(683, Math.Max(1, 683 * area.Height / area.Width)));
            using var stream = new System.IO.MemoryStream();
            small.Save(stream, System.Drawing.Imaging.ImageFormat.Jpeg);
            return stream.ToArray();
        }
        catch (Exception error)
        {
            Log("ePharm: снимок экрана покупателя не удался: " + error.Message);
            return null;
        }
    }

    /// <summary>A board that hangs on DDC/CI must not hold the whole diagnostics back.</summary>
    private static async Task<string> ProbeDisplaysAsync()
    {
        try
        {
            var probe = Task.Run(DisplayProbe.Describe);
            return await Task.WhenAny(probe, Task.Delay(TimeSpan.FromSeconds(20))) == probe
                ? await probe
                : "Мониторы не ответили за 20 секунд.";
        }
        catch (Exception error) { return "Мониторы опросить не удалось: " + error.Message; }
    }

    /// <summary>Answers first, then restarts the same way as after a key change: start a new copy and exit.</summary>
    private async Task RestartForCommandAsync(TillCommandDto command)
    {
        var executable = Environment.ProcessPath;
        if (string.IsNullOrWhiteSpace(executable))
        {
            await _epharm!.SendCommandResultAsync(command.Id, "failed", "Не удалось определить путь программы.", null);
            return;
        }
        await _epharm!.SendCommandResultAsync(command.Id, "done", "Программа ePharm перезапускается.", null);
        Log("ePharm: перезапуск по команде из админки");
        await Dispatcher.InvokeAsync(() =>
        {
            try
            {
                Process.Start(new ProcessStartInfo(executable) { UseShellExecute = true, WorkingDirectory = AppContext.BaseDirectory });
                Application.Current.Shutdown();
            }
            catch (Exception error)
            {
                Log("ePharm: перезапуск не удался: " + error.Message);
            }
        });
    }

    private List<TillDiagnosticsEntry> DiagnosticsEntries()
    {
        var state = new StringBuilder();
        state.AppendLine($"Собрано: {DateTimeOffset.Now:yyyy-MM-dd HH:mm:ss zzz}");
        state.AppendLine($"Версия ePharm: {AppUpdater.CurrentVersion()}");
        state.AppendLine($"Windows: {Environment.OSVersion.VersionString}, 64 бит: {Environment.Is64BitOperatingSystem}, компьютер: {Environment.MachineName}");
        state.AppendLine($"Аптека: {_posmConfig?.PharmacyId}, касса: {_posmConfig?.ResolveDeviceId()}");
        state.AppendLine($"Стандарт-Н (кто продаёт): {StaffSourceStatus}");
        state.AppendLine($"Остатки Стандарт-Н: {StockStatus}");
        state.AppendLine($"Пользователь Стандарт-Н на кассе: {(_currentPharmacistId ?? "").Trim()}");
        state.AppendLine($"Технические работы: {(_noticeState?.Maintenance?.ToString() ?? "неизвестно")}");
        state.AppendLine($"Свободно на диске C: {FreeDiskMb("C:\\")} МБ, память процесса: {Environment.WorkingSet / (1024 * 1024)} МБ");
        state.AppendLine();
        state.AppendLine("Мониторы:");
        foreach (var screen in System.Windows.Forms.Screen.AllScreens)
            state.AppendLine($"  {screen.DeviceName} {screen.Bounds.Width}x{screen.Bounds.Height}{(screen.Primary ? " (основной)" : "")}");
        state.AppendLine();
        state.AppendLine("Процессы:");
        try
        {
            foreach (var name in Process.GetProcesses().Select(p => p.ProcessName).Distinct(StringComparer.OrdinalIgnoreCase).OrderBy(n => n))
                state.AppendLine("  " + name);
        }
        catch (Exception error) { state.AppendLine("  (не удалось: " + error.Message + ")"); }

        var receipts = _posmConfig?.ReceiptCaptureDir;
        return new List<TillDiagnosticsEntry>
        {
            new("state.txt", Text: state.ToString()),
            new("customerdisplay-log.txt", SourcePath: LogPath, MaxBytes: 3L * 1024 * 1024),
            new("receipts-listing.txt", Text: TillDiagnostics.Listing(receipts)),
            new("observed-groups.json", SourcePath: receipts == null ? null : System.IO.Path.Combine(receipts, "observed-groups", "groups.json"), MaxBytes: 512 * 1024),
            new("standardn-identity-diagnostics.txt", SourcePath: @"C:\Epharm\standardn-identity-diagnostics.txt", MaxBytes: 256 * 1024),
            new("standardn-stock-schema.txt", Text: _stockDb?.StockSchemaText() ?? "остатки не используются"),
            new("standardn-stock.csv", Text: _stockDb?.StockResearchCsv() ?? "остатки не используются"),
        };
    }

    private static long FreeDiskMb(string root)
    {
        try { return new System.IO.DriveInfo(root).AvailableFreeSpace / (1024 * 1024); }
        catch { return -1; }
    }
}
