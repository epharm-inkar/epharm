using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using CustomerDisplay.Config;
using CustomerDisplay.Models.Posm;
using CustomerDisplay.Services;

namespace CustomerDisplay
{
    /// <summary>
    /// POSM-рекомендации (ТЗ §4) — аддитивная надстройка над существующим MainWindow.
    /// Логика тонкая и fail-safe: любые ошибки сети/конфига не должны влиять на работу кассы
    /// и зеркалирование чека. Вызовы-хуки (InitPosm / OnProductScanned /
    /// OnCartChangedLocalOnly / OnReceiptFinalized)
    /// дёргаются из MainWindow.xaml.cs в трёх точках.
    /// </summary>
    public partial class MainWindow
    {
        private EpharmConfig? _posmConfig;
        private EpharmApiClient? _epharm;
        private OfflineOutbox? _outbox;
        private PendingShownPings? _pendingShownPings;
        private List<Recommendation> _unconfirmedRecommendations = new();
        private Models.ReceiptItem? _displayScannedItem;
        private OutboxFlusher? _flusher;
        private SaleReporter? _saleReporter;
        private ReceiptArtifactStore? _receiptArtifacts;
        private System.Threading.Timer? _fiscalReceiptTimer;
        private int _fiscalReceiptPollBusy;
        private string? _activeReceiptDraftId;
        private StandardNDbLookup? _standardNDb;
        private CheckoutSession _session = new();

        // Текущий фармацевт/кассир. Цепочка источников (по убыванию приоритета):
        //   1) БД Стандарт-Н: ACTIVEUSERS либо открытая SESSIONS/SP$SESSIONS;
        //   2) токен kassir=/cashier= из лога кассы — fallback, когда БД недоступна/пуста.
        // При ОШИБКЕ БД прежнее значение НЕ затирается (сбой БД ≠ «кассир вышел»).
        private string _currentPharmacistId = "";
        private string _currentPharmacistName = "";
        private long? _currentStandardNSessionId;
        // true — текущее значение пришло из БД (лог-fallback не должен его перебивать).
        private bool _pharmacistFromDb;

        private CancellationTokenSource? _recoCts;
        private readonly SemaphoreSlim _recommendGate = new(1, 1);
        private RecommendationWindow? _recoWindow;
        private ConflictNotificationWindow? _conflictWindow;

        // Рекомендации, которые уже показаны и всё ещё актуальны для текущей корзины.
        // Важно: backend идемпотентно возвращает тот же eventId для sessionId+ruleId. Если просто
        // держать eventId до конца чека, то сценарий "удалили товар → просканировали снова" больше
        // никогда не покажет рекомендацию. Поэтому состояние привязано к trigger barcode/name и
        // автоматически вычищается, когда исходного товара больше нет в корзине.
        private readonly Dictionary<string, ShownRecommendationState> _shownRecommendations = new();

        // Offers the pharmacist closed with × (16.12.2026, Саша: «если закрыть, заново его открывает»): pairs of
        // basket product and offered product. They stay closed until the receipt ends; a product scanned later
        // still opens its own offers, and «Подсказки по чеку» in the ePharm menu still shows everything.
        private readonly HashSet<string> _dismissedOffers = new(StringComparer.Ordinal);

        // Конфликты, уже показанные в этом чеке (подпись = kind+триггер+ruleIds) — чтобы
        // баннер «недоступно» не всплывал повторно на каждое изменение корзины.
        private readonly Dictionary<string, string?> _shownConflictSigs = new();

        private sealed class ShownRecommendationState
        {
            public string EventId { get; init; } = "";
            public RecommendationTriggerBinding? LocalTrigger { get; init; }
            public string? TriggerSku { get; init; }
            public string? TriggerIpartId { get; init; }
            public string? TriggerBarcode { get; init; }
            public string? TriggerName { get; init; }
        }

        /// <summary>
        /// Монитор КЛИЕНТА (куда выведен киоск промо+чек). Заполняется в MoveToSecondScreenFullscreen.
        /// Рекомендации сюда НЕ показываем — только на экран фармацевта.
        /// </summary>
        internal System.Windows.Forms.Screen? CustomerScreen { get; set; }
        private string _lastScreenRoleLog = "";

        /// <summary>
        /// Экран ФАРМАЦЕВТА = монитор, который НЕ занят клиентским киоском. Если монитор один
        /// (демо в VM) — он же; в реальной кассе с 2 мониторами popup уйдёт на экран кассира,
        /// а клиент его (и бонус!) не увидит.
        /// </summary>
        private System.Windows.Forms.Screen PharmacistScreen()
        {
            var screens = System.Windows.Forms.Screen.AllScreens;
            var standardNScreen = TryGetStandardNScreen(out var source);
            if (standardNScreen != null)
            {
                EnsureCustomerDisplaySeparateFrom(standardNScreen, source);
                LogScreenRoles(standardNScreen, source);
                return standardNScreen;
            }

            // Legacy fallback for unusual Standard-N builds whose top-level window cannot be
            // enumerated. Never rely on Screen.AllScreens ordering, which is not a Windows API
            // contract; prefer primary unless it is already reserved for the customer kiosk.
            var pharmacist = screens.FirstOrDefault(s =>
                s.Primary && (CustomerScreen == null || !s.Bounds.Equals(CustomerScreen.Bounds)));
            pharmacist ??= screens.FirstOrDefault(s =>
                CustomerScreen == null || !s.Bounds.Equals(CustomerScreen.Bounds));
            pharmacist ??= System.Windows.Forms.Screen.PrimaryScreen ?? screens[0];
            LogScreenRoles(pharmacist, "fallback: primary/non-customer");
            return pharmacist;
        }

        private System.Windows.Forms.Screen? TryGetStandardNScreen(out string source)
        {
            var screen = FindStandardNScreen(out source);
            return screen == null ? null : WorkScreenOf(screen, ref source);
        }

        /// <summary>Where the register's window stands, whether it belongs there or not.</summary>
        private System.Windows.Forms.Screen? FindStandardNScreen(out string source)
        {
            source = "Standard-N window not found";
            try
            {
                using var currentProcess = Process.GetCurrentProcess();
                var currentSessionId = currentProcess.SessionId;
                var candidates = new List<(int Score, int ProcessId, string Process, string Title, IntPtr Handle)>();
                foreach (var process in Process.GetProcesses())
                {
                    using (process)
                    {
                        try
                        {
                            if (process.Id == Environment.ProcessId || process.SessionId != currentSessionId) continue;
                            var handle = process.MainWindowHandle;
                            if (handle == IntPtr.Zero || !IsWindowVisible(handle)) continue;
                            var processName = process.ProcessName;
                            var title = process.MainWindowTitle;
                            var score = StandardNWindowIdentity.Score(processName, title);
                            if (score < 60) continue;
                            candidates.Add((score, process.Id, processName, title, handle));
                        }
                        catch
                        {
                            // Protected/system processes are expected during desktop enumeration.
                        }
                    }
                }

                var best = candidates
                    .OrderByDescending(candidate => candidate.Score)
                    .ThenBy(candidate => candidate.ProcessId)
                    .FirstOrDefault();
                if (best.Handle == IntPtr.Zero) return null;

                var screen = System.Windows.Forms.Screen.FromHandle(best.Handle);
                source = $"Standard-N hwnd: pid={best.ProcessId}, process={best.Process}, title={best.Title}";
                return screen;
            }
            catch
            {
                return null;
            }
        }

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool IsWindowVisible(IntPtr hWnd);

        private void LogScreenRoles(System.Windows.Forms.Screen pharmacist, string source)
        {
            var customer = CustomerScreen?.DeviceName ?? "—";
            var signature = $"{pharmacist.DeviceName}|{customer}|{source}";
            if (string.Equals(_lastScreenRoleLog, signature, StringComparison.Ordinal)) return;
            _lastScreenRoleLog = signature;
            Log($"Роли экранов: фармацевт={pharmacist.DeviceName} {pharmacist.Bounds}; " +
                $"клиент={customer}; источник={source}");
        }

        /// <summary>Вызывается из конструктора MainWindow. Поднимает клиент, если интеграция включена.</summary>
        private void InitPosm()
        {
            try
            {
                _posmConfig = EpharmConfig.Load();
                ConfigureLogPath(_posmConfig.AppLogPath);
                _standardNDb = new StandardNDbLookup(_posmConfig, Log) { CashierProcessStartedUtc = CashierProcessStartedUtc };
                if (_posmConfig.Enabled)
                {
                    // Pilot installations registered an individual device credential for the
                    // fulfillment API while posm.json still contained the retired fleet key.
                    // Promote the DPAPI-protected credential in memory before creating any API
                    // client, so recommendations, sales, heartbeat and updater all use the same
                    // revocable per-device identity. posm.json is intentionally left untouched.
                    var deviceId = _posmConfig.ResolveDeviceId();
                    var pharmacyId = _posmConfig.PharmacyId.Trim();
                    var storedCredential = new FulfillmentCredentialStore(_posmConfig.FulfillmentCredentialPath)
                        .Load(deviceId, pharmacyId);
                    var resolvedDeviceKey = PosmDeviceCredentialResolver.Resolve(
                        _posmConfig.DeviceKey,
                        deviceId,
                        pharmacyId,
                        storedCredential?.DeviceId,
                        storedCredential?.PharmacyId,
                        storedCredential?.Token);
                    if (!string.Equals(resolvedDeviceKey, _posmConfig.DeviceKey, StringComparison.Ordinal))
                    {
                        _posmConfig.DeviceKey = resolvedDeviceKey;
                        Log("Индивидуальный ключ POSM восстановлен из защищённого хранилища устройства.");
                    }
                    _epharm = new EpharmApiClient(_posmConfig, Log);
                    Dispatcher.BeginInvoke(System.Windows.Threading.DispatcherPriority.Background, new Action(InitStaffSelfTray));
                    // Источник №1 сверки: гарантированная доставка чеков/результатов через outbox.
                    _outbox = new OfflineOutbox(_posmConfig.OutboxDbPath);
                    _pendingShownPings = new PendingShownPings(
                        _posmConfig.OutboxDbPath + ".shown-pending", _outbox.Enqueue, Log);
                    _saleReporter = new SaleReporter(_posmConfig, _outbox);
                    if (_posmConfig.ReceiptCaptureEnabled)
                    {
                        try
                        {
                            var fiscalSource = new FiscalReceiptInboxSource(
                                _posmConfig.FiscalReceiptInboxDir,
                                _posmConfig.FiscalReceiptTrustedSources,
                                _posmConfig.FiscalReceiptMaxClockSkewSec,
                                _posmConfig.FiscalReceiptMaxArtifactMb);
                            _receiptArtifacts = new ReceiptArtifactStore(
                                _posmConfig.ReceiptCaptureDir,
                                fiscalSource,
                                Log,
                                _posmConfig.ReceiptCaptureActiveRetentionDays,
                                _posmConfig.FiscalReceiptCompletedRetentionHours);
                            var recovered = _receiptArtifacts.RecoverPending(_outbox);
                            _fiscalReceiptTimer = new System.Threading.Timer(
                                _ => PollFiscalReceiptInbox(),
                                null,
                                TimeSpan.Zero,
                                TimeSpan.FromSeconds(_posmConfig.FiscalReceiptPollSec));
                            Log($"Exact-only захват фискальных чеков включён: " +
                                $"inbox={_posmConfig.FiscalReceiptInboxDir}, store={_posmConfig.ReceiptCaptureDir}; " +
                                $"восстановлено pending={recovered}");
                        }
                        catch (Exception ex)
                        {
                            // Structured sales still reach outbox if the isolated fiscal source fails.
                            _receiptArtifacts = null;
                            Log($"Захват фискального оригинала недоступен: {ex.GetBaseException().Message}");
                        }
                    }
                    if (_receiptArtifacts == null)
                    {
                        try
                        {
                            // Physical receipt/session correlation must survive restart even when
                            // the optional original-PDF source is disabled or temporarily unavailable.
                            _receiptArtifacts = new ReceiptArtifactStore(_posmConfig.ReceiptCaptureDir,
                                new UnavailableFiscalReceiptSource(), Log, _posmConfig.ReceiptCaptureActiveRetentionDays,
                                _posmConfig.FiscalReceiptCompletedRetentionHours);
                            _receiptArtifacts.RecoverPending(_outbox);
                            Log("Локальные наблюдения физических чеков включены; получение фискальных оригиналов недоступно.");
                        }
                        catch (Exception ex)
                        {
                            Log("Локальное сохранение чеков недоступно; неподтверждённые продажи не отправляются: " +
                                ex.GetBaseException().Message);
                        }
                    }
                    _flusher = new OutboxFlusher(
                        _outbox,
                        _epharm,
                        _posmConfig.OutboxFlushSec,
                        OnOutboxDelivered);
                    Log($"POSM включён: backend={string.Join(" -> ", _posmConfig.GetBackendBaseUris())}, аптека={_posmConfig.PharmacyId}");
                }
                else
                {
                    // Частая причина «видео/рекомендации не работают»: Enabled=false в posm.json
                    // ИЛИ пустой PharmacistId/PharmacyId. Пишем явно, чтобы было видно в логе.
                    var why = string.IsNullOrWhiteSpace(_posmConfig.PharmacyId) ? "пустой PharmacyId"
                        : "Enabled=false";
                    Log($"POSM ВЫКЛЮЧЕН ({why}) → ни рекомендаций, ни видео из админки. " +
                        "Проверь posm.json (Enabled, PharmacyId). Фармацевт берётся из лога кассы (kassir=).");
                }
            }
            catch (Exception ex)
            {
                Log($"POSM init error: {ex.Message}");
            }
        }

        /// <summary>
        /// Вызывается только после скана/добавления товара в Стандарт-Н. Debounce схлопывает
        /// быстрые последовательные сканы в один актуальный запрос по текущей корзине.
        /// Удаления/скидки/локальная очистка чека сюда не попадают и backend не нагружают.
        /// </summary>
        private void OnProductScanned(Models.ReceiptItem scannedItem)
        {
            CaptureCurrentSellerForSession();
            SaveActiveReceiptDraft();
            if (_epharm == null || _posmConfig == null) return;

            _recoCts?.Cancel();
            _recoCts = new CancellationTokenSource();
            var token = _recoCts.Token;
            var debounceMs = _posmConfig.DebounceMs;
            var scannedSnapshot = scannedItem.Clone();
            _ = Task.Run(async () =>
            {
                try
                {
                    if (debounceMs > 0)
                        await Task.Delay(debounceMs, token).ConfigureAwait(false);
                    if (token.IsCancellationRequested) return;
                    await RunRecommendCheckAsync("scan", scannedSnapshot, token, waitForPrevious: true).ConfigureAwait(false);
                }
                catch (OperationCanceledException) { /* новый товар отменил прошлый запрос */ }
                catch (Exception ex) { Log($"POSM recommend error: {ex.Message}"); }
            }, token);
        }

        /// <summary>
        /// Локальное изменение корзины без сетевого запроса: удаление позиции, очистка чека,
        /// пересчёт скидки. Дубликат наблюдения от второго источника передаёт false и сохраняет
        /// активный запрос; реальное изменение корзины отменяет устаревший snapshot.
        /// </summary>
        private void OnCartChangedLocalOnly(bool cancelPendingRecommendation = true)
        {
            if (_posmConfig == null) return;
            if (ReceiptItems.Count == 0)
            {
                _recoCts?.Cancel();
                DiscardActiveReceiptDraft();
                ResetRecommendationUiState(closeWindows: true);
                StartNewCheckoutSession();
                return;
            }
            if (cancelPendingRecommendation) _recoCts?.Cancel();
            SaveActiveReceiptDraft();
            CloseStaleRecommendationWindowForCurrentCart();
            PruneShownStateForCurrentCart();
        }

        private async Task RunRecommendCheckAsync(
            string reason,
            Models.ReceiptItem? scannedItem,
            CancellationToken token,
            bool waitForPrevious = false)
        {
            if (_epharm == null || _posmConfig == null) return;
            var waitMs = Math.Max(500, _posmConfig.RecommendTimeoutMs + 500);
            var entered = waitForPrevious
                ? await _recommendGate.WaitAsync(TimeSpan.FromMilliseconds(waitMs), token).ConfigureAwait(false)
                : await _recommendGate.WaitAsync(0, token).ConfigureAwait(false);
            if (!entered)
            {
                Log($"POSM recommend skipped ({reason}): предыдущий запрос ещё выполняется");
                return;
            }

            try
            {
                List<string> requestLogItems = new();
                string? requestPharmacistId = null;
                string? requestPharmacistName = null;
                var request = await Dispatcher.InvokeAsync(() =>
                {
                    var req = _session.BuildRequest(_posmConfig, ReceiptItems, scannedItem);
                    req.SourceNamespace = RecommendSourceNamespace(req);
                    req.StockFilter = CanFilterByStock;
                    if (req.Cart.Count == 0)
                    {
                        ResetRecommendationUiState(closeWindows: true);
                        return null;
                    }
                    PruneShownStateForCurrentCart();
                    requestPharmacistId = req.PharmacistId;
                    requestPharmacistName = req.PharmacistName;
                    requestLogItems = req.Cart
                        .Select(i => $"sentSku={i.Sku ?? "—"}, ean={i.Barcode ?? "—"}, " +
                                     $"name={i.Name ?? "—"}, qty={i.Qty:0.###}")
                        .ToList();
                    return req;
                });
                if (request == null) return;

                Log($"POSM recommend request ({reason}): pharmacistId={requestPharmacistId ?? "—"}, " +
                    $"pharmacistName={requestPharmacistName ?? "—"}; " +
                    string.Join(" | ", requestLogItems));

                var resp = await _epharm.RecommendAsync(request, token).ConfigureAwait(false);
                if (resp == null)
                {
                    await Dispatcher.InvokeAsync(() =>
                    {
                        if (token.IsCancellationRequested) return;
                        if (_recoWindow != null) _unconfirmedRecommendations = _recoWindow.Recommendations.ToList();
                        _recoWindow?.Close();
                    });
                    return;
                }
                var recommendations = await KeepInStockAsync(resp,
                    resp.Recommendations ?? new List<Recommendation>(), token).ConfigureAwait(false);
                token.ThrowIfCancellationRequested();
                await Dispatcher.InvokeAsync(() =>
                {
                    if (token.IsCancellationRequested) return;
                    _receiptOffers.Clear();
                    _receiptOffers.AddRange(recommendations.Where(r => r != null));
                });
                var responseConflicts = resp.Conflicts ?? new List<Conflict>();
                Log($"POSM recommend response ({reason}): recs={recommendations.Count}, conflicts={responseConflicts.Count}");
                foreach (var rec in recommendations
                    .Where(r => r.IsSubstitution)
                    .Take(RecommendationPopupModelBuilder.MaxPerKind)
                    .Concat(recommendations
                        .Where(r => !r.IsSubstitution)
                        .Take(RecommendationPopupModelBuilder.MaxPerKind)))
                {
                    Log($"POSM recommend candidate: rule={rec.RuleId}, event={rec.EventId}, kind={rec.Kind}, " +
                        $"triggerProductId={rec.TriggerSku ?? "—"}, triggerIpartId={rec.TriggerIpartId ?? "—"}, " +
                        $"triggerEAN={rec.TriggerBarcode ?? "—"}, triggerName={rec.TriggerName ?? "—"}, " +
                        $"recommend={rec.RecommendName}");
                }

                // OnProductScanned/OnCartChangedLocalOnly cancel this token whenever the cart changes.
                // Therefore a live response already belongs to the current cart snapshot and is authoritative.
                // Re-matching it locally used to drop valid recommendations because backend triggerSku is our
                // catalog productId while Standard-N exposes iPartID. Stale responses remain protected by CTS.
                token.ThrowIfCancellationRequested();

                await Dispatcher.InvokeAsync(() =>
                {
                    if (token.IsCancellationRequested) return;
                    var conflicts = responseConflicts.Where(c => c != null && !ConflictShown(c)).ToList();
                    var notDismissed = recommendations
                        .Where(r => !_dismissedOffers.Contains(RecommendationPopupModelBuilder.DismissKey(r))).ToList();
                    var recs = RecommendationVisibility.Reconcile(
                        _recoWindow?.Recommendations ?? _unconfirmedRecommendations, notDismissed, RecommendationShown);
                    _unconfirmedRecommendations.Clear();
                    _displayScannedItem = scannedItem;
                    if (conflicts.Count > 0) ShowConflicts(conflicts);
                    if (recs.Count == 0) _recoWindow?.Close();
                    else if (_recoWindow != null)
                    {
                        _recoWindow.UpdateRecommendations(recs);
                        _recoWindow.PreferTrigger(scannedItem?.Barcode, scannedItem?.PartId > 0 ? scannedItem.PartId.ToString() : null, scannedItem?.Name);
                    }
                    else ShowRecommendations(recs, scannedItem);
                });
            }
            finally
            {
                _recommendGate.Release();
            }
        }

        /// <summary>Открыть форму карты клиента (CDP §5.6) — на экране фармацевта.</summary>
        private void ShowCdpForm()
        {
            var form = new CdpForm(_epharm, _posmConfig);
            // окно CDP — для фармацевта; центрируем на его мониторе
            var s = PharmacistScreen().Bounds;
            form.Left = s.Left + (s.Width - form.Width) / 2;
            form.Top = s.Top + 120;
            form.Show();
        }

        /// <summary>
        /// Демо-данные рекомендации (Аквалор → Аквамарис) — как в ТЗ Figure 11 и live-демо r_001.
        /// Используется и для клавиши D, и для режима превью экрана фармацевта.
        /// </summary>
        private static Recommendation DemoRecommendation() => new Recommendation
        {
            EventId = "demo",
            Kind = "substitution",
            TriggerName = "Аквалор Норм спрей",
            TriggerVolume = "150 мл",
            TriggerPrice = 2390,
            RecommendSku = "p_aquamaris_norm",
            RecommendName = "Аквамарис Норм спрей",
            RecommendVendor = "Jadran Galenski",
            RecommendVolume = "150 мл",
            RecommendStock = "в наличии 14 уп.",
            RecommendPrice = 2890,
            PartnerLabel = "ПАРТНЁР EPHARM",
            Bonus = 520,
            Script = "Если ринит у ребёнка — Аквамарис мягче распыляет и подходит с 1 года. Состав почти идентичен.",
            Comparison = new List<ComparisonRow>
            {
                new ComparisonRow { Label = "Состав", TriggerValue = "изотонический раствор", RecommendValue = "✓ изотоническая вода Адриатики", RecommendHighlight = true },
                new ComparisonRow { Label = "Объём", TriggerValue = "150 мл", RecommendValue = "150 мл", RecommendHighlight = false },
                new ComparisonRow { Label = "Распылитель", TriggerValue = "стандартный", RecommendValue = "✓ мягкий душ — для детей с 1 года", RecommendHighlight = true },
                new ComparisonRow { Label = "Срок годн.", TriggerValue = "18 мес", RecommendValue = "✓ 36 мес после вскрытия", RecommendHighlight = true },
            },
            GoalText = "цель «7/10 замен Аквамарис в мае»",
            GoalBonus = 2000,
        };

        /// <summary>Демо cross-sell (допродажа) — к спрею от насморка предлагаем аспиратор.</summary>
        private static Recommendation DemoCrossSell() => new Recommendation
        {
            EventId = "demo-cross",
            Kind = "crosssell",
            TriggerName = "Аквамарис Норм спрей",
            TriggerVolume = "150 мл",
            RecommendSku = "p_humer_aspirator",
            RecommendName = "Хьюмер аспиратор назальный",
            RecommendPrice = 3200,
            PartnerLabel = "ПАРТНЁР EPHARM",
            Bonus = 300,
            Script = "К спрею предложите аспиратор — маме удобнее очищать нос ребёнку, нос дышит сразу.",
            Advantages = new List<string>
            {
                "Сочетается с солевым спреем",
                "Многоразовый, мягкие насадки",
                "Для детей с рождения",
            },
        };

        private static Recommendation DemoReplacementVariant(
            string eventId,
            string name,
            string vendor,
            int price,
            int bonus,
            string script) => new Recommendation
        {
            EventId = eventId,
            Kind = "substitution",
            TriggerName = "Аквалор Норм спрей",
            TriggerVolume = "150 мл",
            RecommendSku = eventId,
            RecommendName = name,
            RecommendVendor = vendor,
            RecommendVolume = "150 мл",
            RecommendPrice = price,
            Bonus = bonus,
            Script = script,
        };

        private static Recommendation DemoCrossSellVariant(
            string eventId,
            string name,
            string vendor,
            int price,
            int bonus,
            string script) => new Recommendation
        {
            EventId = eventId,
            Kind = "crosssell",
            TriggerName = "Аквамарис Норм спрей",
            TriggerVolume = "150 мл",
            RecommendSku = eventId,
            RecommendName = name,
            RecommendVendor = vendor,
            RecommendPrice = price,
            Bonus = bonus,
            Script = script,
        };

        /// <summary>Полный демо-набор: замена + допродажа в едином прокручиваемом списке.</summary>
        private static List<Recommendation> DemoRecommendations() => new List<Recommendation>
        {
            DemoRecommendation(),
            DemoReplacementVariant(
                "demo-sub-2", "Аквамарис Стронг", "Jadran Galenski", 3_490, 580,
                "Для выраженной заложенности — более интенсивное орошение."),
            DemoReplacementVariant(
                "demo-sub-3", "Линаква спрей", "Grotex", 2_390, 420,
                "Более доступный вариант с мягким распылением."),
            DemoReplacementVariant(
                "demo-sub-4", "Маример беби", "Gilbert", 2_750, 450,
                "Подходит для ежедневной гигиены носа ребёнка."),
            DemoReplacementVariant(
                "demo-sub-5", "Физиомер Нормал джет", "Laboratoires de la Mer", 3_190, 500,
                "Насадка-душ для равномерного орошения."),
            DemoCrossSell(),
            DemoCrossSellVariant(
                "demo-cross-2", "Салфетки детские влажные", "Inkar", 690, 120,
                "Удобно для гигиены после промывания."),
            DemoCrossSellVariant(
                "demo-cross-3", "Бальзам для носа", "Inkar", 1_290, 180,
                "Помогает ухаживать за кожей вокруг носа."),
        };

        /// <summary>
        /// Демо-показ popup рекомендации (клавиша D в киоске) — увидеть UI наглядно
        /// без кассы Стандарт-Н и без backend. Outcome уходит в никуда (fail-safe).
        /// </summary>
        public void ShowDemoRecommendation() => ShowRecommendations(DemoRecommendations());

        /// <summary>
        /// Режим «только экран фармацевта» (EPHARM_PHARMACIST_PREVIEW=true) — для скринов поверх
        /// Стандарт-Н. Киоск не показываем (прячем окно); выводим одну карточку (frameless, поверх
        /// всех окон) без авто-закрытия (1ч — успеть заскринить). Закрытие/Esc → выход.
        /// </summary>
        private void EnterPharmacistPreview()
        {
            Log("Режим превью экрана фармацевта (без киоска) — карточка поверх Стандарт-Н.");
            Hide(); // прячем киоск-окно: на экране остаётся только карточка поверх кассы
            try
            {
                var win = new RecommendationWindow(DemoRecommendations(), autoCloseSec: 0, targetScreen: null);
                // В превью выходим, только когда окно полностью закрыто (по всем рекомендациям
                // принято решение, либо ✕). Приём одной реко НЕ закрывает приложение — можно
                // принять и замену, и кросс-селл по очереди.
                win.Closed += (_, _) => System.Windows.Application.Current.Shutdown();
                win.Show();
            }
            catch (Exception ex)
            {
                Log($"preview error: {ex.Message}");
                System.Windows.Application.Current.Shutdown();
            }
        }

        /// <summary>Показать одну рекомендацию (обёртка над списком).</summary>
        private void ShowRecommendation(Recommendation rec) =>
            ShowRecommendations(new List<Recommendation> { rec });

        /// <summary>
        /// Показать рекомендации (замена и/или cross-sell) одной компактной прокручиваемой карточкой.
        /// popup ВСЕГДА на экран фармацевта (не клиентский киоск). Бонус — не для клиента.
        /// </summary>
        private void ShowRecommendations(
            List<Recommendation> recs,
            Models.ReceiptItem? scannedItem = null)
        {
            if (recs == null || recs.Count == 0) return;
            if (SkipRecommendationsForNotice()) return;
            _displayScannedItem = scannedItem;
            BeginRecommendationNotice();
            var previous = _recoWindow;

            // Availability is a snapshot, not a perpetual promise. Expire after a minute;
            // a subsequent scan can refresh it. Dismissing a card still records no sale/outcome.
            var target = PharmacistScreen();
            var win = new RecommendationWindow(recs, 60, target, _currentPharmacistName);
            win.PreferTrigger(scannedItem?.Barcode, scannedItem?.PartId > 0 ? scannedItem.PartId.ToString() : null, scannedItem?.Name);
            _recoWindow = win;
            previous?.Close();
            win.Expired += () => _unconfirmedRecommendations = win.Recommendations.ToList();
            win.DismissedByUser += () =>
            {
                foreach (var r in win.Recommendations) _dismissedOffers.Add(RecommendationPopupModelBuilder.DismissKey(r));
                _unconfirmedRecommendations.Clear();
                Log($"POSM popup закрыт фармацевтом: {win.Recommendations.Count} подсказок не всплывут снова до конца чека");
            };
            win.Displayed += diagnostics =>
            {
                // Only the open product tab is on screen; other tabs count once they are opened.
                foreach (var r in win.VisibleRecommendations.Where(r => !RecommendationShown(r)))
                {
                    // Mark shown only after native coordinates, visibility and topmost state were
                    // verified on the pharmacist monitor. Loaded alone can be off-screen under DPI scaling.
                    MarkRecommendationShown(r, _displayScannedItem);
                    var kind = r.IsSubstitution ? "замена" : "кросс-селл";
                    Log($"POSM popup показан: {kind} → {r.RecommendName} " +
                        $"(EAN {r.RecommendBarcode ?? "—"}), бонус {r.Bonus} ₸");
                }
                Log($"POSM popup verified: {diagnostics}");
            };
            win.DisplayCheckFailed += diagnostics =>
                Log($"POSM popup visibility not verified; retrying without scanner focus: {diagnostics}");
            win.Closed += (_, _) =>
            {
                if (!ReferenceEquals(_recoWindow, win)) return;
                _recoWindow = null;
                EndRecommendationNotice();
            };
            try
            {
                win.Show();
            }
            catch (Exception ex)
            {
                if (ReferenceEquals(_recoWindow, win))
                {
                    _recoWindow = null;
                    EndRecommendationNotice();
                }
                Log($"POSM popup не удалось открыть: {ex.Message}; следующий скан повторит показ");
            }
        }

        /// <summary>Подпись конфликта для дедупликации в рамках чека (kind + триггер + правила).</summary>
        private static string ConflictSig(Conflict c) =>
            (c.Kind ?? "") + "|" + (c.TriggerName ?? "") + "|" + string.Join(",", c.RuleIds ?? new List<string>());

        /// <summary>Уже показывали этот конфликт в текущем чеке? (баннер не всплывает повторно).</summary>
        private bool ConflictShown(Conflict c) => _shownConflictSigs.ContainsKey(ConflictSig(c));

        /// <summary>
        /// Показать баннер конфликта(ов) (T2): backend нашёл правило, но применить нельзя — выводим
        /// причину фармацевту. Не блокирует кассу, авто-закрывается; на экране ФАРМАЦЕВТА (не клиент).
        /// </summary>
        private void ShowConflicts(List<Conflict> conflicts)
        {
            if (conflicts == null || conflicts.Count == 0) return;
            foreach (var c in conflicts) _shownConflictSigs[ConflictSig(c)] = c.TriggerName;
            _conflictWindow?.Close();

            var win = new ConflictNotificationWindow(conflicts, _posmConfig?.PopupAutoCloseSec ?? 8, PharmacistScreen());
            win.Closed += (_, _) => { if (ReferenceEquals(_conflictWindow, win)) _conflictWindow = null; };
            _conflictWindow = win;
            win.Show();
        }

        private bool RecommendationShown(Recommendation rec) =>
            !string.IsNullOrWhiteSpace(rec.EventId) && _shownRecommendations.ContainsKey(rec.EventId);

        private void MarkRecommendationShown(Recommendation rec, Models.ReceiptItem? scannedItem)
        {
            if (string.IsNullOrWhiteSpace(rec.EventId)) return;
            var localTrigger = RecommendationTriggerBinding.Resolve(
                ReceiptItems,
                scannedItem,
                rec.TriggerIpartId,
                rec.TriggerBarcode,
                rec.TriggerName);
            _shownRecommendations[rec.EventId] = new ShownRecommendationState
            {
                EventId = rec.EventId,
                LocalTrigger = localTrigger,
                TriggerSku = rec.TriggerSku,
                TriggerIpartId = rec.TriggerIpartId,
                TriggerBarcode = rec.TriggerBarcode,
                TriggerName = rec.TriggerName,
            };
            EnqueueShownPing(rec);
        }

        /// <summary>
        /// Пинг «рекомендация показана» (V032) в outbox — гарантированная доставка факта и времени
        /// показа фармацевту (для аналитики «время до продажи»). id = "shown_"+eventId → один пинг на
        /// событие (INSERT OR IGNORE идемпотентно). Демо-карточки (клавиша D / превью) не шлём — их
        /// eventId нет в БД. Любая ошибка проглатывается: касса не должна тормозить из-за телеметрии.
        /// </summary>
        private void EnqueueShownPing(Recommendation recommendation)
        {
            var eventId = recommendation.EventId;
            if (eventId.StartsWith("demo", StringComparison.OrdinalIgnoreCase)) return;
            var shownAt = DateTimeOffset.UtcNow;
            RewardShownEvidence? evidence = null;
            try { evidence = CaptureRewardShown(recommendation, shownAt); }
            catch { Log("Reward baseline unavailable; ordinary display telemetry continues without monetary evidence."); }
            if (_pendingShownPings?.Record(eventId, shownAt, evidence) != true)
                Log("shown-ping: pending buffer unavailable or full; display telemetry is not durable");
        }

        private bool RecommendationAppliesToCurrentCart(Recommendation rec)
        {
            if (rec == null) return false;

            // Старый/неполный backend может не вернуть trigger-поля. В этом случае не скрываем
            // рекомендацию: лучше показать её, чем потерять валидную акцию из-за неполного DTO.
            if (string.IsNullOrWhiteSpace(rec.TriggerSku) &&
                string.IsNullOrWhiteSpace(rec.TriggerIpartId) &&
                string.IsNullOrWhiteSpace(rec.TriggerBarcode) &&
                string.IsNullOrWhiteSpace(rec.TriggerName))
                return true;

            return CartContainsTrigger(rec.TriggerSku, rec.TriggerBarcode, rec.TriggerName, rec.TriggerIpartId);
        }

        private void CloseStaleRecommendationWindowForCurrentCart()
        {
            var win = _recoWindow;
            if (win == null) return;

            var remaining = RecommendationVisibility.ForCart(win.Recommendations, ShownRecommendationAppliesToCurrentCart);
            if (remaining.Count == win.Recommendations.Count) return;
            Log("POSM popup обновлён: удалены только рекомендации отсутствующих товаров");
            win.UpdateRecommendations(remaining, freshResponse: false);
        }

        private bool ShownRecommendationAppliesToCurrentCart(Recommendation rec)
        {
            if (!string.IsNullOrWhiteSpace(rec.EventId) &&
                _shownRecommendations.TryGetValue(rec.EventId, out var shown) &&
                shown.LocalTrigger != null)
                return shown.LocalTrigger.IsPresent(ReceiptItems);

            return RecommendationAppliesToCurrentCart(rec);
        }

        private void PruneShownStateForCurrentCart()
        {
            if (_shownRecommendations.Count > 0)
            {
                foreach (var kv in _shownRecommendations.ToList())
                {
                    var applies = kv.Value.LocalTrigger?.IsPresent(ReceiptItems) ??
                        CartContainsTrigger(
                            kv.Value.TriggerSku,
                            kv.Value.TriggerBarcode,
                            kv.Value.TriggerName,
                            kv.Value.TriggerIpartId);
                    if (!applies)
                        _shownRecommendations.Remove(kv.Key);
                }
            }

            if (_shownConflictSigs.Count > 0)
            {
                foreach (var kv in _shownConflictSigs.ToList())
                {
                    if (!CartContainsTrigger(null, null, kv.Value))
                        _shownConflictSigs.Remove(kv.Key);
                }
            }
        }

        private bool CartContainsTrigger(string? sku, string? barcode, string? name, string? ipartId = null)
        {
            if (RecommendationTriggerBinding.Resolve(
                    ReceiptItems,
                    lastScanned: null,
                    triggerIpartId: ipartId,
                    triggerBarcode: barcode,
                    triggerName: name) != null)
                return true;

            // Compatibility for old backends that used triggerSku for the local iPartID rather
            // than the catalog product id and omitted all explicit trigger identity fields.
            return string.IsNullOrWhiteSpace(ipartId) &&
                string.IsNullOrWhiteSpace(barcode) &&
                string.IsNullOrWhiteSpace(name) &&
                !string.IsNullOrWhiteSpace(sku) &&
                ReceiptItems.Where(IsRealCashItem).Any(item =>
                    string.Equals(item.PartId.ToString(), sku.Trim(), StringComparison.OrdinalIgnoreCase));
        }

        private static bool IsRealCashItem(Models.ReceiptItem item) => item.PartId > 0;

        private void ResetRecommendationUiState(bool closeWindows)
        {
            _recoCts?.Cancel();
            if (closeWindows)
            {
                _recoWindow?.Close();
                _recoWindow = null;
                _conflictWindow?.Close();
                _conflictWindow = null;
            }
            _shownRecommendations.Clear();
            _unconfirmedRecommendations.Clear();
            _shownConflictSigs.Clear();
            _receiptOffers.Clear();
            _dismissedOffers.Clear();
            // A new receipt: offers with the same bonus get a new order, so every manufacturer gets the top rows.
            RecommendationPopupModelBuilder.TieSeed = new Random().Next();
        }

        /// <summary>Every offer of the current receipt from the last server answer, for «Подсказки по чеку».</summary>
        private readonly List<Recommendation> _receiptOffers = new();

        /// <summary>
        /// The ePharm icon menu «Подсказки по чеку»: opens the popup again with every offer of the current receipt,
        /// one tab per product, also after the cashier closed it. Offers already shown are not counted twice.
        /// </summary>
        private void ReopenReceiptRecommendations()
        {
            if (EpharmPaused) { ShowMaintenanceWindow(); return; }
            if (_recoWindow != null) { _recoWindow.Activate(); return; }
            var offers = RecommendationPopupModelBuilder.LimitPerTrigger(_receiptOffers);
            if (offers.Count == 0 || ReceiptItems.Count == 0)
            {
                Log("ePharm: подсказок по текущему чеку нет.");
                return;
            }
            ShowRecommendations(offers, _displayScannedItem);
        }


        private void SaveActiveReceiptDraft()
        {
            if (_standardNCurrentReceipt?.Documents != null)
            {
                SavePhysicalReceiptDrafts();
                return;
            }
            if (_receiptArtifacts == null || _saleReporter == null || ReceiptItems.Count == 0) return;
            try
            {
                CaptureCurrentSellerForSession();
                var draft = _saleReporter.Build(
                    _session,
                    ReceiptItems,
                    _standardNDocumentId,
                    _standardNDocumentId.HasValue ? "standardn-active" : "cash-log-active",
                    DateTimeOffset.UtcNow);
                if (draft == null) return;
                _receiptArtifacts.SaveDraft(draft);
                if (!string.IsNullOrWhiteSpace(_activeReceiptDraftId) &&
                    !string.Equals(_activeReceiptDraftId, draft.SaleId, StringComparison.Ordinal))
                {
                    // The first cash-log event can precede discovery of DOCS.ID. Once Firebird
                    // supplies the stable document id, remove the obsolete session-keyed draft.
                    _receiptArtifacts.DiscardDraft(_activeReceiptDraftId);
                }
                _activeReceiptDraftId = draft.SaleId;
            }
            catch (Exception ex)
            {
                Log($"Черновик активного чека временно не сохранён: {ex.GetBaseException().Message}");
            }
        }

        private sealed class UnavailableFiscalReceiptSource : IFiscalReceiptSource
        {
            public FiscalReceiptLookupResult Find(SaleReport sale) =>
                FiscalReceiptLookupResult.NotReady("optional fiscal original source is unavailable");
            public void CleanupAccepted(FiscalReceiptManifest manifest, string sourceManifestFileName) =>
                throw new InvalidOperationException("Fiscal handoff cleanup is unavailable.");
        }

        private void DiscardActiveReceiptDraft()
        {
            if (_receiptArtifacts == null || string.IsNullOrWhiteSpace(_activeReceiptDraftId)) return;
            _receiptArtifacts.DiscardDraft(_activeReceiptDraftId);
            _activeReceiptDraftId = null;
        }

        private void OnOutboxDelivered(OutboxItem item)
        {
            try
            {
                if (string.Equals(item.Kind, "sale", StringComparison.OrdinalIgnoreCase))
                {
                    _receiptArtifacts?.MarkSaleDelivered(item.Id);
                    return;
                }
                if (string.Equals(item.Kind, "fiscal-sale", StringComparison.OrdinalIgnoreCase))
                {
                    var sale = JsonSerializer.Deserialize<SaleReport>(item.Payload, EpharmJson.Options);
                    if (sale != null && !string.IsNullOrWhiteSpace(sale.ArtifactSha256))
                        _receiptArtifacts?.MarkFiscalMetadataDelivered(sale.SaleId, sale.ArtifactSha256);
                }
            }
            catch (Exception ex)
            {
                Log($"ACK outbox {item.Id} получен, но marker локального retention не записан: " +
                    ex.GetBaseException().Message);
            }
        }

        private void PollFiscalReceiptInbox()
        {
            if (Interlocked.Exchange(ref _fiscalReceiptPollBusy, 1) != 0) return;
            try
            {
                var store = _receiptArtifacts;
                var outbox = _outbox;
                if (store == null || outbox == null) return;
                var result = store.RefreshFiscalArtifacts(outbox);
                if (result.Captured > 0 || result.Cleaned > 0)
                {
                    Log($"Фискальные артефакты: сохранено={result.Captured}, " +
                        $"удалено по retention={result.Cleaned}");
                }
            }
            catch (Exception ex)
            {
                Log($"Фоновая проверка фискального inbox завершилась ошибкой: {ex.GetBaseException().Message}");
            }
            finally
            {
                Interlocked.Exchange(ref _fiscalReceiptPollBusy, 0);
            }
        }

        private void CaptureCurrentSellerForSession()
        {
            if (_session.SellerCaptured) return;
            _session.CaptureSeller(
                _currentPharmacistId,
                _currentPharmacistName,
                _currentStandardNSessionId);
            if (!_session.SellerCaptured) return;

            Log($"Продавец чека зафиксирован: id={(_session.PharmacistId.Length == 0 ? "—" : _session.PharmacistId)}, " +
                $"name={(_session.PharmacistName.Length == 0 ? "—" : _session.PharmacistName)}, " +
                $"standardNSession={_session.StandardNSessionId?.ToString() ?? "—"}");
        }

        private void StartNewCheckoutSession()
        {
            _session = new CheckoutSession();
            _rewardSnapshot = null;
        }
    }
}
