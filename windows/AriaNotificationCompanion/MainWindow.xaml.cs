using System.Collections.Generic;
using Microsoft.UI.Dispatching;
using Microsoft.UI.Xaml;
using Windows.Media.Core;
using Windows.Media.Playback;
using Windows.Media.SpeechSynthesis;
using Windows.UI.Notifications;
using Windows.Storage;
using Windows.UI.Notifications.Management;

namespace Aria.NotificationCompanion;

public sealed partial class MainWindow : Window
{
    private readonly SpeechSynthesizer _speechSynthesizer = new();
    private readonly MediaPlayer _mediaPlayer = new();
    private readonly Queue<string> _speechQueue = new();
    private readonly HashSet<uint> _announcedNotificationIds = new();
    private UserNotificationListener? _listener;
    private TaskCompletionSource<bool>? _activePlayback;
    private bool _isListening;
    private bool _isSpeaking;
    private string? _speechPlaybackError;

    public MainWindow()
    {
        InitializeComponent();
        WhatsAppCheckBox.IsChecked = ReadAppPreference("whatsapp", true);
        SlackCheckBox.IsChecked = ReadAppPreference("slack", true);
        OtherAppsCheckBox.IsChecked = ReadAppPreference("otherApps", false);
        WhatsAppCheckBox.Checked += (_, _) => SaveAppPreference("whatsapp", true);
        WhatsAppCheckBox.Unchecked += (_, _) => SaveAppPreference("whatsapp", false);
        SlackCheckBox.Checked += (_, _) => SaveAppPreference("slack", true);
        SlackCheckBox.Unchecked += (_, _) => SaveAppPreference("slack", false);
        OtherAppsCheckBox.Checked += (_, _) => SaveAppPreference("otherApps", true);
        OtherAppsCheckBox.Unchecked += (_, _) => SaveAppPreference("otherApps", false);
        _mediaPlayer.MediaEnded += (_, _) => _activePlayback?.TrySetResult(true);
        _mediaPlayer.MediaFailed += (_, args) =>
        {
            _speechPlaybackError = args.ErrorMessage;
            _activePlayback?.TrySetResult(true);
        };
    }

    private async void EnableButton_Click(object sender, RoutedEventArgs args)
    {
        if (_isListening)
        {
            StopListening();
            return;
        }

        EnableButton.IsEnabled = false;
        try
        {
            var access = await UserNotificationListener.Current.RequestAccessAsync();
            if (access != UserNotificationListenerAccessStatus.Allowed)
            {
                StatusText.Text = $"Windows notification access was not granted ({access}). You can change this in Windows Settings under Notifications.";
                return;
            }

            StartListening();
        }
        catch (Exception error)
        {
            StatusText.Text = $"Could not enable notification listening: {error.Message}";
        }
        finally
        {
            EnableButton.IsEnabled = true;
        }
    }

    private void StartListening()
    {
        if (_isListening)
        {
            return;
        }

        _listener = UserNotificationListener.Current;
        if (_listener.GetAccessStatus() != UserNotificationListenerAccessStatus.Allowed)
        {
            StatusText.Text = "Windows notification access is unavailable. Use the button to request access.";
            return;
        }

        _listener.NotificationChanged += Listener_NotificationChanged;
        _isListening = true;
        EnableButton.Content = "Stop listening";
        StatusText.Text = "Listening for new WhatsApp and Slack notifications. Notification text is not read.";
    }

    private void StopListening()
    {
        if (_listener is not null)
        {
            _listener.NotificationChanged -= Listener_NotificationChanged;
            _listener = null;
        }

        _isListening = false;
        EnableButton.Content = "Enable Windows notification access";
        StatusText.Text = "Not listening. Windows permission remains under your control.";
    }

    private void Listener_NotificationChanged(
        UserNotificationListener sender,
        UserNotificationChangedEventArgs args)
    {
        if (args.ChangeKind == UserNotificationChangedKind.Removed)
        {
            DispatcherQueue.TryEnqueue(() => _announcedNotificationIds.Remove(args.UserNotificationId));
            return;
        }

        if (args.ChangeKind != UserNotificationChangedKind.Added)
        {
            return;
        }

        try
        {
            var notification = sender.GetNotification(args.UserNotificationId);
            var appName = notification?.AppInfo?.DisplayInfo?.DisplayName;
            if (string.IsNullOrWhiteSpace(appName))
            {
                return;
            }

            if (!DispatcherQueue.TryEnqueue(
                DispatcherQueuePriority.Normal,
                () => HandleNotification(args.UserNotificationId, appName)))
            {
                System.Diagnostics.Debug.WriteLine("Notification event could not be dispatched to the companion UI.");
            }
        }
        catch (Exception error)
        {
            DispatcherQueue.TryEnqueue(() =>
                StatusText.Text = $"Could not read a Windows notification: {error.Message}");
        }
    }

    private void HandleNotification(uint notificationId, string appName)
    {
        if (!_announcedNotificationIds.Add(notificationId))
        {
            return;
        }

        string? sourceName = null;
        if (WhatsAppCheckBox.IsChecked == true &&
            appName.Contains("WhatsApp", StringComparison.OrdinalIgnoreCase))
        {
            sourceName = "WhatsApp";
        }
        else if (SlackCheckBox.IsChecked == true &&
            appName.Contains("Slack", StringComparison.OrdinalIgnoreCase))
        {
            sourceName = "Slack";
        }
        else if (OtherAppsCheckBox.IsChecked == true &&
            !appName.Contains("Aria", StringComparison.OrdinalIgnoreCase))
        {
            sourceName = appName.Trim();
            if (sourceName.Length > 40)
            {
                sourceName = sourceName[..40];
            }
        }

        if (sourceName is null)
        {
            _announcedNotificationIds.Remove(notificationId);
            return;
        }

        ActivityList.Items.Insert(0, $"{DateTime.Now:t} — You have a notification from {sourceName}.");
        if (ActivityList.Items.Count > 30)
        {
            ActivityList.Items.RemoveAt(ActivityList.Items.Count - 1);
        }

        _speechQueue.Enqueue($"You have a notification from {sourceName}.");
        if (!_isSpeaking)
        {
            _ = PlaySpeechQueueAsync();
        }
    }

    private async Task PlaySpeechQueueAsync()
    {
        _isSpeaking = true;
        try
        {
            while (_speechQueue.Count > 0)
            {
                var message = _speechQueue.Dequeue();
                using var stream = await _speechSynthesizer.SynthesizeTextToStreamAsync(message);
                var playback = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
                _activePlayback = playback;
                _speechPlaybackError = null;
                _mediaPlayer.Source = MediaSource.CreateFromStream(stream, stream.ContentType);
                _mediaPlayer.Play();

                await playback.Task.WaitAsync(TimeSpan.FromSeconds(30));
                _mediaPlayer.Source = null;
                _activePlayback = null;

                if (!string.IsNullOrWhiteSpace(_speechPlaybackError))
                {
                    StatusText.Text = $"Speech playback failed: {_speechPlaybackError}";
                }
            }

            private static bool ReadAppPreference(string key, bool fallback)
            {
                return ApplicationData.Current.LocalSettings.Values.TryGetValue(key, out var value) &&
                    value is bool enabled
                    ? enabled
                    : fallback;
            }

            private static void SaveAppPreference(string key, bool enabled)
            {
                ApplicationData.Current.LocalSettings.Values[key] = enabled;
            }
        }
        catch (Exception error)
        {
            StatusText.Text = $"Could not speak a notification: {error.Message}";
        }
        finally
        {
            _activePlayback = null;
            _isSpeaking = false;
            if (_speechQueue.Count > 0)
            {
                _ = PlaySpeechQueueAsync();
            }
        }
    }
}
