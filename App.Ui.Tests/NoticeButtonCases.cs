using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using CustomerDisplay;
using CustomerDisplay.Services;

/// <summary>
/// INK-608 (Grigoriy 18.12.2026): the HQ notice offers «Перейти в личный кабинет» as its main button and a quiet
/// «Закрыть» («Следующее» in a series). The cabinet button counts the notice as closed first, then asks for the
/// ePharm window; «Закрыть» only closes.
/// </summary>
internal static partial class Program
{
    private static async Task HqNoticeButtons(Dictionary<string, bool> proof)
    {
        var now = DateTimeOffset.Now;
        TillMessage Message(string id) => new(id, "Курс «Петровакс»: до 31 декабря включительно",
            "Успейте пройти: «Мой кабинет», раздел «Обучение».", now.AddMinutes(-1), null, true);

        var events = new List<string>();
        var single = new EpharmMessageWindow(Message("ui-cabinet"), 1, 1, now, _screen);
        single.Dismissed += m => events.Add("dismissed:" + m.Id);
        single.CabinetRequested += m => events.Add("cabinet:" + m.Id);
        single.Show();
        await Idle();
        var buttons = NoticeButtons(single);
        Check(proof, "single-notice-has-two-buttons", buttons.Count == 2);
        Check(proof, "main-button-is-cabinet", (string)buttons[0].Content == "Перейти в личный кабинет");
        Check(proof, "second-button-is-close", (string)buttons[1].Content == "Закрыть");
        Check(proof, "cabinet-button-is-wider", buttons[0].ActualWidth > buttons[1].ActualWidth);
        Check(proof, "button-text-fits", buttons.All(Fits));
        buttons[0].RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
        await Until(() => !single.IsVisible);
        Check(proof, "cabinet-closes-then-opens-cabinet",
            events.SequenceEqual(new[] { "dismissed:ui-cabinet", "cabinet:ui-cabinet" }));

        events.Clear();
        var closing = new EpharmMessageWindow(Message("ui-close"), 1, 1, now, _screen);
        closing.Dismissed += m => events.Add("dismissed:" + m.Id);
        closing.CabinetRequested += m => events.Add("cabinet:" + m.Id);
        closing.Show();
        await Idle();
        NoticeButtons(closing)[1].RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
        await Until(() => !closing.IsVisible);
        Check(proof, "close-only-closes", events.SequenceEqual(new[] { "dismissed:ui-close" }));

        var series = new EpharmMessageWindow(Message("ui-series"), 1, 2, now, _screen);
        series.Show();
        await Idle();
        var seriesButtons = NoticeButtons(series);
        Check(proof, "series-second-button-is-next", (string)seriesButtons[1].Content == "Следующее");
        Check(proof, "series-button-text-fits", seriesButtons.All(Fits));
        series.Close();
    }

    /// <summary>The two big buttons under the text (the × in the header is not one of them).</summary>
    private static List<Button> NoticeButtons(DependencyObject root)
    {
        var found = new List<Button>();
        void Walk(DependencyObject node)
        {
            if (node is Button button && button.Content is string text && text != "✕") found.Add(button);
            foreach (var child in LogicalTreeHelper.GetChildren(node).OfType<DependencyObject>()) Walk(child);
        }
        Walk(root);
        return found;
    }

    /// <summary>The caption is not cut: its desired width fits into the button.</summary>
    private static bool Fits(Button button)
    {
        var text = new TextBlock { Text = (string)button.Content, FontSize = button.FontSize, FontWeight = button.FontWeight, FontFamily = button.FontFamily };
        text.Measure(new Size(double.PositiveInfinity, double.PositiveInfinity));
        return text.DesiredSize.Width + 8 <= button.ActualWidth;
    }
}
