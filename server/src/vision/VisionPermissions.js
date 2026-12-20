// server/src/vision/VisionPermissions.js
// Manages explicit user consent, capture pause/stop state, and sensitive-window blocklists.

const DEFAULT_BLOCKED_APPS = [
    'keepass',
    'keepassxc',
    '1password',
    'bitwarden',
    'lastpass',
    'dashlane',
    'roboform',
    'authy',
    'credential',
    'securesystem',
    'winlogon',
];

const DEFAULT_BLOCKED_TITLES = [
    'incognito',
    'inprivate',
    'private browsing',
    'password manager',
    'enter password',
    'sign in -',
    'online banking',
    'netbanking',
    'checkout',
    'payment',
    'credit card',
    'recovery phrase',
    'seed phrase',
    'two-factor',
    '2fa',
];

export class VisionPermissions {
    constructor(opts = {}) {
        this.enabled = false; // Strictly opt-in: OFF by default
        this.paused = false;
        this.allowCloudVision = true;
        this.allowCloudOcr = true;
        this.maxTempCaptures = opts.maxTempCaptures ?? 10;
        this.blockedApps = new Set([...DEFAULT_BLOCKED_APPS, ...(opts.blockedApps || []).map(s => s.toLowerCase())]);
        this.blockedTitles = new Set([...DEFAULT_BLOCKED_TITLES, ...(opts.blockedTitles || []).map(s => s.toLowerCase())]);
        this.lastConsentChange = null;
    }

    enable(options = {}) {
        this.enabled = true;
        this.paused = false;
        if (typeof options.allowCloudVision === 'boolean') this.allowCloudVision = options.allowCloudVision;
        if (typeof options.allowCloudOcr === 'boolean') this.allowCloudOcr = options.allowCloudOcr;
        this.lastConsentChange = new Date().toISOString();
        return this.getStatus();
    }

    disable() {
        this.enabled = false;
        this.paused = false;
        this.lastConsentChange = new Date().toISOString();
        return this.getStatus();
    }

    pause() {
        this.paused = true;
        return this.getStatus();
    }

    resume() {
        if (this.enabled) this.paused = false;
        return this.getStatus();
    }

    isAllowedToCapture({ ignoreEnabledFlag = false } = {}) {
        if (!ignoreEnabledFlag && !this.enabled) {
            return { allowed: false, reason: 'Screen Awareness is OFF. Enable it first to grant capture permission.' };
        }
        if (this.paused) {
            return { allowed: false, reason: 'Screen Awareness is paused.' };
        }
        return { allowed: true };
    }

    checkWindowSensitive(activeWindow) {
        if (!activeWindow) return { sensitive: false };
        const app = (activeWindow.application || '').toLowerCase();
        const title = (activeWindow.title || '').toLowerCase();

        for (const blocked of this.blockedApps) {
            if (app.includes(blocked)) {
                return { sensitive: true, reason: `Blocked sensitive application: "${activeWindow.application}"` };
            }
        }
        for (const keyword of this.blockedTitles) {
            if (title.includes(keyword)) {
                return { sensitive: true, reason: `Blocked sensitive window title matching "${keyword}"` };
            }
        }
        return { sensitive: false };
    }

    getStatus() {
        return {
            enabled: this.enabled,
            paused: this.paused,
            allowCloudVision: this.allowCloudVision,
            allowCloudOcr: this.allowCloudOcr,
            maxTempCaptures: this.maxTempCaptures,
            lastConsentChange: this.lastConsentChange,
        };
    }
}

export default VisionPermissions;
