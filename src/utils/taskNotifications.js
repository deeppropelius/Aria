export function announceTaskUpdate({
    title,
    body,
    desktopNotifications,
    spokenAlerts,
    rate = 1,
    pitch = 1,
}, browser = globalThis) {
    if (!browser.document?.hidden) {
        return { notificationShown: false, speechQueued: false, speechUnavailable: false };
    }

    let notificationShown = false;
    let speechQueued = false;
    let speechUnavailable = false;

    if (desktopNotifications && browser.Notification?.permission === 'granted') {
        const notification = new browser.Notification(title, {
            body,
            tag: 'aria-task-update',
        });
        notification.onclick = () => {
            browser.focus();
            notification.close();
        };
        notificationShown = true;
    }

    if (spokenAlerts) {
        if (browser.speechSynthesis && browser.SpeechSynthesisUtterance) {
            const utterance = new browser.SpeechSynthesisUtterance(body);
            utterance.rate = rate;
            utterance.pitch = pitch;
            browser.speechSynthesis.speak(utterance);
            speechQueued = true;
        } else {
            speechUnavailable = true;
        }
    }

    return { notificationShown, speechQueued, speechUnavailable };
}
