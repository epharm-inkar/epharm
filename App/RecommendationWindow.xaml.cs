using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Threading;
using CustomerDisplay.Models.Posm;
using CustomerDisplay.Services;

namespace CustomerDisplay
{
    /// <summary>
    /// Compact informational popup over Standard-N. Replacement and cross-sell suggestions are
    /// shown together as mouse-scrollable lists (up to five rows per kind). When several products of
    /// the receipt have offers, one tab per product (25.11.2026, Grigoriy): the last scanned product
    /// is open, earlier ones stay one click away. There are no accept/reject controls because the
    /// actual receipt remains the source of truth.
    /// </summary>
    public partial class RecommendationWindow : Window
    {
        private readonly List<Recommendation> _recs;

        public Recommendation Current => _recs[0];
        public Recommendation Recommendation => _recs[0];
        public IReadOnlyList<Recommendation> Recommendations => _recs;

        private readonly DispatcherTimer? _autoClose;
        private readonly System.Windows.Forms.Screen? _targetScreen;
        private readonly DispatcherTimer _topmostGuard = new() { Interval = TimeSpan.FromSeconds(1) };
        private IntPtr _hwnd;
        private bool _contentRendered;
        private bool _displayAnnounced;
        private string? _lastDisplayFailure;
        private DateTimeOffset _lastDisplayFailureAt;

        /// <summary>
        /// Fired after rendered native-window visibility evidence, not merely a successful Show().
        /// This is not an acknowledgment that a human saw or read the recommendation.
        /// </summary>
        public event Action<string>? Displayed;
        public event Action<string>? DisplayCheckFailed;
        public event Action? Expired;

        /// <summary>The pharmacist closed the popup with ×: its offers must not open again in this receipt (16.12.2026).</summary>
        public event Action? DismissedByUser;

        /// <summary>Where the popup stands, shared by every popup of this till run and kept in a file between runs.</summary>
        private static PixelPoint? s_cornerOffset;
        private static bool s_cornerOffsetLoaded;
        private static PixelPoint? CornerOffset
        {
            get
            {
                if (!s_cornerOffsetLoaded)
                {
                    s_cornerOffset = PopupPositionStore.Load(PopupPositionStore.DefaultPath);
                    s_cornerOffsetLoaded = true;
                }
                return s_cornerOffset;
            }
        }

        /// <summary>How many offers fit without scrolling (owner 16.12.2026: «показывать только три первые»).</summary>
        internal const int VisibleOfferRows = 3;
        private const double DefaultOffersMaxHeight = 700;
        private bool _dragging;
        private NativeMethods.Point _dragStartCursor;
        private NativeMethods.Rect _dragStartWindow;

        public RecommendationWindow(
            Recommendation rec,
            int autoCloseSec = 30,
            System.Windows.Forms.Screen? targetScreen = null,
            string? pharmacistName = null)
            : this(new List<Recommendation> { rec }, autoCloseSec, targetScreen, pharmacistName)
        {
        }

        /// <param name="recs">Up to five replacements and five cross-sell suggestions.</param>
        /// <param name="targetScreen">Pharmacist monitor (never the customer display).</param>
        /// <param name="pharmacistName">Seller read from Standard-N, shown so the pharmacist sees the sale is credited to them.</param>
        public RecommendationWindow(
            List<Recommendation> recs,
            int autoCloseSec = 30,
            System.Windows.Forms.Screen? targetScreen = null,
            string? pharmacistName = null)
        {
            InitializeComponent();
            ShowActivated = false;
            Topmost = true;
            SetPharmacistName(pharmacistName);

            // Every offer of the basket is kept; each product's tab shows at most 5 replacements and 5 cross-sells.
            _recs = (recs ?? new List<Recommendation>()).Where(rec => rec != null).ToList();
            if (_recs.Count == 0) _recs.Add(new Recommendation());

            _targetScreen = targetScreen;
            Render();
            if (NewYearSeason.IsOn(DateTime.Now)) ApplyNewYearTheme();
            OffersScroll.PreviewMouseDown += OnOffersMiddleDown;
            OffersScroll.PreviewMouseUp += OnOffersMiddleUp;
            OffersScroll.LostMouseCapture += (_, _) => StopAutoScroll();
            _autoScroll.Tick += OnAutoScrollTick;
            HeaderBorder.MouseLeftButtonDown += OnHeaderMouseDown;
            HeaderBorder.MouseMove += OnHeaderMouseMove;
            HeaderBorder.MouseLeftButtonUp += (_, e) => { if (_dragging) { HeaderBorder.ReleaseMouseCapture(); e.Handled = true; } };
            HeaderBorder.LostMouseCapture += (_, _) => EndDrag();

            if (autoCloseSec > 0)
            {
                _autoClose = new DispatcherTimer { Interval = TimeSpan.FromSeconds(autoCloseSec) };
                _autoClose.Tick += (_, _) => { Expired?.Invoke(); Close(); };
                _autoClose.Start();
            }

            SourceInitialized += OnSourceInitialized;
            Loaded += OnLoaded;
            ContentRendered += OnContentRendered;
            SizeChanged += OnSizeChanged;
            Closed += OnClosed;
            _topmostGuard.Tick += OnTopmostGuardTick;
        }

        /// <summary>
        /// Shows the seller's name (from Standard-N) in the header. A first name plus surname is enough and keeps
        /// the line short; an empty name hides the greeting. The window never asks the pharmacist to log in.
        /// </summary>
        public void SetPharmacistName(string? pharmacistName)
        {
            var name = ShortName(pharmacistName);
            if (name.Length == 0)
            {
                PharmacistGreeting.Visibility = Visibility.Collapsed;
                return;
            }
            TbPharmacistName.Text = name;
            PharmacistGreeting.Visibility = Visibility.Visible;
        }

        internal static string ShortName(string? raw)
        {
            if (string.IsNullOrWhiteSpace(raw)) return "";
            var parts = raw.Trim().Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
            // Standard-N stores «Фамилия Имя Отчество»; show surname and first name, drop the patronymic.
            var kept = parts.Length <= 2 ? parts : parts.Take(2).ToArray();
            var name = string.Join(' ', kept);
            return name.Length <= 48 ? name : name[..48];
        }

        public void UpdateRecommendations(IEnumerable<Recommendation> recommendations, bool freshResponse = true)
        {
            Dispatcher.VerifyAccess();
            var updated = recommendations.ToList();
            _recs.Clear();
            _recs.AddRange(updated);
            if (_recs.Count == 0) { Close(); return; }
            Render();
            if (freshResponse)
            {
                _autoClose?.Stop();
                _autoClose?.Start();
            }
            // New rows need native display evidence too, without stealing scanner focus.
            _displayAnnounced = false;
            Dispatcher.BeginInvoke(DispatcherPriority.Render, new Action(TryAnnounceDisplayed));
        }

        private string? _selectedTrigger;

        /// <summary>Offers on screen: the open product tab (or the only product), at most 5 per kind.</summary>
        public IReadOnlyList<Recommendation> VisibleRecommendations => LimitPerKind(OffersFor(_selectedTrigger));

        /// <summary>The basket product an offer belongs to: barcode, then Standard-N part, then catalogue id or name.</summary>
        internal static string TriggerKey(Recommendation r) => RecommendationPopupModelBuilder.TriggerKey(r);

        /// <summary>Products with offers in the order the server ranked them (the scanned product first).</summary>
        internal IReadOnlyList<string> TriggerKeys => _recs.Select(TriggerKey).Distinct(StringComparer.Ordinal).ToList();

        private List<Recommendation> OffersFor(string? key)
        {
            var keys = TriggerKeys;
            if (keys.Count <= 1) return _recs;
            var selected = key != null && keys.Contains(key) ? key : keys[0];
            return _recs.Where(r => TriggerKey(r) == selected).ToList();
        }

        private static List<Recommendation> LimitPerKind(IEnumerable<Recommendation> source)
        {
            var all = source.ToList();
            return RecommendationPopupModelBuilder.ByBonus(all.Where(r => r.IsSubstitution)).Take(RecommendationPopupModelBuilder.MaxPerKind)
                .Concat(RecommendationPopupModelBuilder.ByBonus(all.Where(r => !r.IsSubstitution)).Take(RecommendationPopupModelBuilder.MaxPerKind)).ToList();
        }

        /// <summary>
        /// Opens the tab of the product just scanned (barcode, Standard-N part or name). Unknown product: the
        /// current tab stays. The newly visible offers need display evidence before they count as shown.
        /// </summary>
        public void PreferTrigger(string? barcode, string? ipartId, string? name)
        {
            var match = _recs.FirstOrDefault(r =>
                (!string.IsNullOrWhiteSpace(barcode) && string.Equals(r.TriggerBarcode?.Trim(), barcode.Trim(), StringComparison.Ordinal)) ||
                (!string.IsNullOrWhiteSpace(ipartId) && string.Equals(r.TriggerIpartId?.Trim(), ipartId.Trim(), StringComparison.Ordinal)) ||
                (!string.IsNullOrWhiteSpace(name) && string.Equals(r.TriggerName?.Trim(), name.Trim(), StringComparison.OrdinalIgnoreCase)));
            if (match == null) return;
            SelectTrigger(TriggerKey(match));
        }

        private void SelectTrigger(string key)
        {
            if (_selectedTrigger == key) return;
            _selectedTrigger = key;
            Render();
            _displayAnnounced = false;
            Dispatcher.BeginInvoke(DispatcherPriority.Render, new Action(TryAnnounceDisplayed));
        }

        private void Render()
        {
            var keys = TriggerKeys;
            if (_selectedTrigger == null || !keys.Contains(_selectedTrigger)) _selectedTrigger = keys.FirstOrDefault();
            Bind(RecommendationPopupModelBuilder.Build(VisibleRecommendations));
            RenderTabs(keys);
            Dispatcher.BeginInvoke(DispatcherPriority.Loaded, new Action(FitVisibleOffers));
        }

        /// <summary>
        /// The list shows the first three offers and a strip of the fourth, the rest scroll (16.12.2026: the card
        /// covered the receipt). Measured on the real rows, whose height depends on the name and the details.
        /// </summary>
        private void FitVisibleOffers()
        {
            try
            {
                var rows = new List<FrameworkElement>();
                foreach (var list in new[] { SubstitutionList, CrossSellList })
                {
                    if (list.Visibility != Visibility.Visible) continue;
                    for (var i = 0; i < list.Items.Count; i++)
                        if (list.ItemContainerGenerator.ContainerFromIndex(i) is FrameworkElement row) rows.Add(row);
                }
                if (rows.Count <= VisibleOfferRows)
                {
                    OffersScroll.MaxHeight = DefaultOffersMaxHeight;
                    return;
                }
                var last = rows[VisibleOfferRows - 1];
                var bottom = last.TransformToAncestor(OffersScroll).Transform(new Point(0, last.ActualHeight)).Y
                             + OffersScroll.VerticalOffset;
                // A strip of the next offer shows that the list goes on.
                OffersScroll.MaxHeight = Math.Max(120, Math.Min(DefaultOffersMaxHeight, bottom + 22));
            }
            catch (InvalidOperationException)
            {
                OffersScroll.MaxHeight = DefaultOffersMaxHeight;
            }
        }

        private void RenderTabs(IReadOnlyList<string> keys)
        {
            TriggerTabs.Children.Clear();
            TriggerTabsPanel.Visibility = keys.Count > 1 ? Visibility.Visible : Visibility.Collapsed;
            if (keys.Count <= 1) return;
            foreach (var key in keys)
            {
                var offers = LimitPerKind(_recs.Where(r => TriggerKey(r) == key));
                var first = offers.FirstOrDefault();
                var label = TabLabel(first?.TriggerName) + " · " + offers.Count;
                var selected = key == _selectedTrigger;
                var tab = new System.Windows.Controls.Button
                {
                    Content = new System.Windows.Controls.TextBlock { Text = label, TextTrimming = TextTrimming.CharacterEllipsis, MaxWidth = 230 },
                    Padding = new Thickness(10, 4, 10, 5),
                    Margin = new Thickness(0, 0, 6, 0),
                    FontSize = 13,
                    FontWeight = selected ? FontWeights.Bold : FontWeights.SemiBold,
                    Foreground = selected ? System.Windows.Media.Brushes.White : (System.Windows.Media.Brush)new System.Windows.Media.BrushConverter().ConvertFrom("#073F46")!,
                    Background = (System.Windows.Media.Brush)new System.Windows.Media.BrushConverter().ConvertFrom(selected ? "#073F46" : "#EAF3F3")!,
                    BorderThickness = new Thickness(0),
                    Cursor = System.Windows.Input.Cursors.Hand,
                    Focusable = false,
                    ToolTip = first?.TriggerName,
                };
                var captured = key;
                tab.Click += (_, _) => SelectTrigger(captured);
                TriggerTabs.Children.Add(tab);
            }
        }

        /// <summary>Short tab text: the product name without the pack details that follow the dose.</summary>
        internal static string TabLabel(string? triggerName)
        {
            var name = (triggerName ?? "").Trim();
            if (name.Length == 0) return "Товар";
            return name.Length <= 26 ? name : name[..26].TrimEnd() + "…";
        }

        private void Bind(RecommendationPopupModel model)
        {
            var hasSubstitutions = model.Substitutions.Rows.Count > 0;
            var hasCrossSells = model.CrossSells.Rows.Count > 0;
            var topSubstitutionTrigger = hasSubstitutions && model.Substitutions.HasSharedTrigger;
            var topCrossSellTrigger = !hasSubstitutions && hasCrossSells && model.CrossSells.HasSharedTrigger;
            var crossSellMatchesTop = topSubstitutionTrigger && string.Equals(
                model.CrossSells.TriggerText,
                model.Substitutions.TriggerText,
                StringComparison.OrdinalIgnoreCase);

            TbHeadline.Text = model.Headline;
            TopTriggerContext.Visibility = topSubstitutionTrigger || topCrossSellTrigger
                ? Visibility.Visible : Visibility.Collapsed;
            TbTopTriggerLabel.Text = topSubstitutionTrigger ? "Покупатель попросил" : "Уже в чеке";
            TbTopTrigger.Text = topSubstitutionTrigger
                ? model.Substitutions.TriggerText : model.CrossSells.TriggerText;

            PanelSubstitutions.Visibility = hasSubstitutions ? Visibility.Visible : Visibility.Collapsed;
            TbSubstitutionCount.Text = $"ЗАМЕНА · {model.Substitutions.Rows.Count}";
            SubstitutionList.ItemsSource = model.Substitutions.Rows;

            PanelCrossSells.Visibility = hasCrossSells ? Visibility.Visible : Visibility.Collapsed;
            TbCrossSellCount.Text = $"ДОПРОДАЖА · {model.CrossSells.Rows.Count}";
            CrossSellTrigger.Visibility = hasCrossSells && model.CrossSells.HasSharedTrigger &&
                !topCrossSellTrigger && !crossSellMatchesTop
                ? Visibility.Visible : Visibility.Collapsed;
            TbCrossSellTrigger.Text = model.CrossSells.TriggerText;
            CrossSellList.ItemsSource = model.CrossSells.Rows;
        }

        private void OnLoaded(object sender, RoutedEventArgs e)
        {
            try
            {
                ApplyTargetScreenConstraints();
                UpdateLayout();
                PositionAndElevate();
            }
            catch
            {
                // The cash application must keep running. The guard started below retries native
                // placement after the first render even if this initial attempt failed.
            }
            finally
            {
                // Never leave the XAML's startup opacity at zero: native visibility alone is not
                // proof that a pharmacist can see the card.
                Opacity = 1;
                _topmostGuard.Start();
            }
        }

        // Hold the wheel button and move the mouse: the list follows, faster the further from where it was pressed.
        private readonly DispatcherTimer _autoScroll = new() { Interval = TimeSpan.FromMilliseconds(16) };
        private Point _autoScrollOrigin;

        private void OnOffersMiddleDown(object sender, MouseButtonEventArgs e)
        {
            if (e.ChangedButton != MouseButton.Middle || OffersScroll.ScrollableHeight <= 0) return;
            _autoScrollOrigin = e.GetPosition(OffersScroll);
            if (!OffersScroll.CaptureMouse()) return;
            OffersScroll.Cursor = Cursors.ScrollNS;
            _autoScroll.Start();
            e.Handled = true;
        }

        private void OnOffersMiddleUp(object sender, MouseButtonEventArgs e)
        {
            if (e.ChangedButton != MouseButton.Middle || !_autoScroll.IsEnabled) return;
            OffersScroll.ReleaseMouseCapture();
            e.Handled = true;
        }

        private void OnAutoScrollTick(object? sender, EventArgs e)
        {
            var delta = Mouse.GetPosition(OffersScroll).Y - _autoScrollOrigin.Y;
            if (Math.Abs(delta) < 6) return;
            OffersScroll.ScrollToVerticalOffset(OffersScroll.VerticalOffset + delta / 6);
        }

        private void StopAutoScroll()
        {
            _autoScroll.Stop();
            OffersScroll.Cursor = null;
        }

        /// <summary>New Year look: tinsel with toys over the header, the title moved below it.</summary>
        public void ApplyNewYearTheme()
        {
            NewYearGarland.Visibility = Visibility.Visible;
            HeaderBorder.Padding = new Thickness(16, 40, 9, 9);
        }

        private void OnSourceInitialized(object? sender, EventArgs e)
        {
            _hwnd = new WindowInteropHelper(this).Handle;
            if (_hwnd == IntPtr.Zero) return;

            // ShowActivated=false covers normal WPF activation. WS_EX_NOACTIVATE also prevents the
            // native topmost reassertion from taking keyboard/scanner focus away from Standard-N.
            var style = NativeMethods.GetWindowLongPtr(_hwnd, NativeMethods.GwlExStyle);
            NativeMethods.SetWindowLongPtr(
                _hwnd,
                NativeMethods.GwlExStyle,
                new IntPtr(style.ToInt64() | NativeMethods.WsExNoActivate | NativeMethods.WsExToolWindow));
            ApplyTargetScreenConstraints();
        }

        private void OnContentRendered(object? sender, EventArgs e)
        {
            _contentRendered = true;
            Dispatcher.BeginInvoke(DispatcherPriority.Render, new Action(TryAnnounceDisplayed));
        }

        private void OnSizeChanged(object sender, SizeChangedEventArgs e)
        {
            if (!_contentRendered || !e.HeightChanged) return;
            Dispatcher.BeginInvoke(DispatcherPriority.Background, new Action(TryAnnounceDisplayed));
        }

        private void OnTopmostGuardTick(object? sender, EventArgs e)
        {
            if (!_contentRendered || _dragging) return;
            TryAnnounceDisplayed();
        }

        private void OnClosed(object? sender, EventArgs e)
        {
            // A popup closed while it is being dragged must not restart its auto-close timer in EndDrag.
            _dragging = false;
            _topmostGuard.Stop();
            _autoClose?.Stop();
            _autoScroll.Stop();
        }

        private void ApplyTargetScreenConstraints()
        {
            var screen = TargetScreen();
            var dpi = TargetDpiScale(screen);
            var area = screen.WorkingArea;
            var constraints = PopupWindowPlacement.ConstrainDipSize(
                new PixelRect(area.Left, area.Top, area.Width, area.Height),
                dpi.X,
                dpi.Y,
                desiredWidthDip: 500,
                desiredMaxHeightDip: 900);
            Width = constraints.Width;
            MaxHeight = constraints.MaxHeight;
        }

        private void TryAnnounceDisplayed()
        {
            string diagnostics;
            try
            {
                if (PositionAndElevate(out diagnostics))
                {
                    _lastDisplayFailure = null;
                    if (_displayAnnounced) return;
                    _displayAnnounced = true;
                    Displayed?.Invoke(diagnostics);
                    return;
                }
            }
            catch (Exception ex)
            {
                diagnostics = ex.GetBaseException().Message;
            }

            var now = DateTimeOffset.UtcNow;
            if (_lastDisplayFailure == diagnostics && now - _lastDisplayFailureAt < TimeSpan.FromSeconds(30))
                return;
            _lastDisplayFailure = diagnostics;
            _lastDisplayFailureAt = now;
            DisplayCheckFailed?.Invoke(diagnostics);
        }

        private bool PositionAndElevate() => PositionAndElevate(out _);

        private bool PositionAndElevate(out string diagnostics)
        {
            diagnostics = "native window handle is unavailable";
            if (_hwnd == IntPtr.Zero || !IsVisible) return false;

            var screen = TargetScreen();
            var area = screen.WorkingArea;
            if (!NativeMethods.GetWindowRect(_hwnd, out var before))
            {
                diagnostics = $"GetWindowRect failed: {Marshal.GetLastWin32Error()}";
                return false;
            }

            // Bottom-right by default (16.12.2026: the top right holds the receipt total), or where it was dragged.
            var point = _dragging
                ? new PixelPoint(before.Left, before.Top)
                : PopupWindowPlacement.FromCornerOffset(
                    new PixelRect(area.Left, area.Top, area.Width, area.Height),
                    before.Width,
                    before.Height,
                    CornerOffset);
            if (!NativeMethods.SetWindowPos(
                    _hwnd,
                    NativeMethods.HwndTopmost,
                    point.X,
                    point.Y,
                    0,
                    0,
                    NativeMethods.SwpNoSize |
                    NativeMethods.SwpNoActivate |
                    NativeMethods.SwpShowWindow))
            {
                diagnostics = $"SetWindowPos failed: {Marshal.GetLastWin32Error()}";
                return false;
            }

            if (!NativeMethods.GetWindowRect(_hwnd, out var after))
            {
                diagnostics = $"GetWindowRect verification failed: {Marshal.GetLastWin32Error()}";
                return false;
            }

            var window = new PixelRect(after.Left, after.Top, after.Width, after.Height);
            var nativeVisible = NativeMethods.IsWindowVisible(_hwnd);
            var minimized = NativeMethods.IsIconic(_hwnd);
            var style = NativeMethods.GetWindowLongPtr(_hwnd, NativeMethods.GwlExStyle).ToInt64();
            var topmost = (style & NativeMethods.WsExTopmost) != 0;
            var noActivate = (style & NativeMethods.WsExNoActivate) != 0;
            var cloakResult = NativeMethods.DwmGetWindowAttribute(
                _hwnd, NativeMethods.DwmwaCloaked, out var cloak, sizeof(uint));
            var cloaked = cloakResult != 0 || cloak != 0;
            // shortcut: sampled content exposure excludes fully obscured windows, not partial
            // overlays; a live Windows cashier smoke test remains necessary for visual acceptance.
            var exposed = PopupWindowPlacement.ContentProbePoints(window).Any(point =>
            {
                var hit = NativeMethods.WindowFromPhysicalPoint(new NativeMethods.Point(point.X, point.Y));
                return hit != IntPtr.Zero && NativeMethods.GetAncestor(hit, NativeMethods.GaRoot) == _hwnd;
            });
            var visible = PopupWindowPlacement.HasDisplayEvidence(
                window, new PixelRect(area.Left, area.Top, area.Width, area.Height),
                _contentRendered, Opacity, nativeVisible, minimized, cloaked, topmost, noActivate, exposed);
            var dpi = TargetDpiScale(screen);
            diagnostics = $"monitor={screen.DeviceName}, primary={screen.Primary}, " +
                $"workArea={area}, dpi={dpi.X:0.##}x{dpi.Y:0.##}, " +
                $"window=({after.Left},{after.Top},{after.Width}x{after.Height}), " +
                $"nativeVisible={nativeVisible}, minimized={minimized}, cloak={cloak}/hr={cloakResult}, " +
                $"nativeTopmost={topmost}, noActivate={noActivate}, contentExposed={exposed}, visible={visible}";
            return visible;
        }

        private System.Windows.Forms.Screen TargetScreen() =>
            _targetScreen ?? System.Windows.Forms.Screen.PrimaryScreen
            ?? throw new InvalidOperationException("Windows did not report a primary monitor.");

        private static (double X, double Y) TargetDpiScale(System.Windows.Forms.Screen screen)
        {
            try
            {
                var center = new NativeMethods.Point(
                    screen.Bounds.Left + screen.Bounds.Width / 2,
                    screen.Bounds.Top + screen.Bounds.Height / 2);
                var monitor = NativeMethods.MonitorFromPoint(center, NativeMethods.MonitorDefaultToNearest);
                if (monitor != IntPtr.Zero &&
                    NativeMethods.GetDpiForMonitor(monitor, 0, out var dpiX, out var dpiY) == 0 &&
                    dpiX > 0 && dpiY > 0)
                    return (dpiX / 96d, dpiY / 96d);
            }
            catch (DllNotFoundException) { }
            catch (EntryPointNotFoundException) { }

            return (1, 1);
        }

        private static class NativeMethods
        {
            internal const int GwlExStyle = -20;
            internal const long WsExNoActivate = 0x08000000L;
            internal const long WsExToolWindow = 0x00000080L;
            internal const long WsExTopmost = 0x00000008L;
            internal const uint GaRoot = 2;
            internal const uint DwmwaCloaked = 14;
            internal const uint SwpNoSize = 0x0001;
            internal const uint SwpNoMove = 0x0002;
            internal const uint SwpNoActivate = 0x0010;
            internal const uint SwpShowWindow = 0x0040;
            internal const uint MonitorDefaultToNearest = 0x00000002;
            internal static readonly IntPtr HwndTopmost = new(-1);

            [StructLayout(LayoutKind.Sequential)]
            internal readonly struct Point
            {
                internal readonly int X;
                internal readonly int Y;
                internal Point(int x, int y) { X = x; Y = y; }
            }

            [StructLayout(LayoutKind.Sequential)]
            internal struct Rect
            {
                internal int Left;
                internal int Top;
                internal int Right;
                internal int Bottom;
                internal readonly int Width => Right - Left;
                internal readonly int Height => Bottom - Top;
            }

            [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW", SetLastError = true)]
            internal static extern IntPtr GetWindowLongPtr(IntPtr hwnd, int index);

            [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW", SetLastError = true)]
            internal static extern IntPtr SetWindowLongPtr(IntPtr hwnd, int index, IntPtr newStyle);

            [DllImport("user32.dll", SetLastError = true)]
            [return: MarshalAs(UnmanagedType.Bool)]
            internal static extern bool SetWindowPos(
                IntPtr hwnd,
                IntPtr insertAfter,
                int x,
                int y,
                int width,
                int height,
                uint flags);

            [DllImport("user32.dll", SetLastError = true)]
            [return: MarshalAs(UnmanagedType.Bool)]
            internal static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);

            [DllImport("user32.dll")]
            [return: MarshalAs(UnmanagedType.Bool)]
            internal static extern bool IsWindowVisible(IntPtr hwnd);

            [DllImport("user32.dll", SetLastError = true)]
            [return: MarshalAs(UnmanagedType.Bool)]
            internal static extern bool GetCursorPos(out Point point);

            [DllImport("user32.dll")]
            [return: MarshalAs(UnmanagedType.Bool)]
            internal static extern bool IsIconic(IntPtr hwnd);

            [DllImport("user32.dll")]
            internal static extern IntPtr WindowFromPhysicalPoint(Point point);

            [DllImport("user32.dll")]
            internal static extern IntPtr GetAncestor(IntPtr hwnd, uint flags);

            [DllImport("dwmapi.dll")]
            internal static extern int DwmGetWindowAttribute(
                IntPtr hwnd, uint attribute, out uint value, int size);

            [DllImport("user32.dll")]
            internal static extern IntPtr MonitorFromPoint(Point point, uint flags);

            [DllImport("shcore.dll")]
            internal static extern int GetDpiForMonitor(
                IntPtr monitor,
                int dpiType,
                out uint dpiX,
                out uint dpiY);
        }

        private void OnCloseClick(object sender, RoutedEventArgs e)
        {
            DismissedByUser?.Invoke();
            Close();
        }

        // Drag by the dark header. Moved through Win32 like the rest of the placement, so the window never takes
        // the keyboard (scanner) focus from Standard-N.
        private void OnHeaderMouseDown(object sender, MouseButtonEventArgs e)
        {
            if (_hwnd == IntPtr.Zero || e.OriginalSource is DependencyObject source && IsInsideButton(source)) return;
            if (!NativeMethods.GetCursorPos(out _dragStartCursor) || !NativeMethods.GetWindowRect(_hwnd, out _dragStartWindow)) return;
            if (!HeaderBorder.CaptureMouse()) return;
            _dragging = true;
            _autoClose?.Stop();
            e.Handled = true;
        }

        private void OnHeaderMouseMove(object sender, MouseEventArgs e)
        {
            if (!_dragging || !NativeMethods.GetCursorPos(out var cursor)) return;
            var area = TargetScreen().WorkingArea;
            var point = PopupWindowPlacement.Clamp(
                new PixelRect(area.Left, area.Top, area.Width, area.Height),
                _dragStartWindow.Width,
                _dragStartWindow.Height,
                _dragStartWindow.Left + cursor.X - _dragStartCursor.X,
                _dragStartWindow.Top + cursor.Y - _dragStartCursor.Y);
            NativeMethods.SetWindowPos(_hwnd, NativeMethods.HwndTopmost, point.X, point.Y, 0, 0,
                NativeMethods.SwpNoSize | NativeMethods.SwpNoActivate);
        }

        private void EndDrag()
        {
            if (!_dragging) return;
            _dragging = false;
            _autoClose?.Start();
            if (!NativeMethods.GetWindowRect(_hwnd, out var rect)) return;
            var area = TargetScreen().WorkingArea;
            var offset = PopupWindowPlacement.CornerOffset(
                new PixelRect(area.Left, area.Top, area.Width, area.Height),
                new PixelRect(rect.Left, rect.Top, rect.Width, rect.Height));
            s_cornerOffset = offset;
            s_cornerOffsetLoaded = true;
            PopupPositionStore.Save(PopupPositionStore.DefaultPath, offset);
        }

        private bool IsInsideButton(DependencyObject source)
        {
            for (var node = source; node != null && !ReferenceEquals(node, HeaderBorder);
                 node = node is System.Windows.Media.Visual
                     ? System.Windows.Media.VisualTreeHelper.GetParent(node)
                     : LogicalTreeHelper.GetParent(node))
                if (node is System.Windows.Controls.Primitives.ButtonBase) return true;
            return false;
        }
    }
}
