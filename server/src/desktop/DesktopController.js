// server/src/desktop/DesktopController.js
// Executes controlled, DPI-aware mouse, keyboard, and safe app-launch actions on Windows.
// Enforces explicit consent, sensitive-window safety checks, and dangerous-hotkey confirmation.

import path from 'path';
import crypto from 'crypto';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import Logger from '../utils/Logger.js';
import { bus, AGENT_EVENTS } from '../core/EventBus.js';
import { visualContextManager } from '../vision/index.js';
import { UIAutomationService } from './UIAutomationService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INPUT_SCRIPT = path.join(__dirname, 'scripts', 'desktop_input.py');

const DANGEROUS_HOTKEYS = new Set(['alt+f4', 'ctrl+w', 'ctrl+shift+delete', 'win+l']);

export class DesktopController {
    constructor() {
        this.enabled = false;              // Explicitly opt-in (OFF by default)
        this.requireConfirmation = true;   // Safe default: ask user before running actions
        this.uiAutomation = new UIAutomationService();
        this._pending = new Map();         // actionId -> { id, prompt, steps, createdAt, activeWindow }
        this._history = [];
    }

    getStatus() {
        return {
            enabled: this.enabled,
            requireConfirmation: this.requireConfirmation,
            pendingCount: this._pending.size,
            pending: [...this._pending.values()],
            recentCount: this._history.length,
        };
    }

    enable({ requireConfirmation } = {}) {
        this.enabled = true;
        if (typeof requireConfirmation === 'boolean') this.requireConfirmation = requireConfirmation;
        Logger.success(`[Desktop] Desktop Control enabled (confirm=${this.requireConfirmation}).`);
        bus.emit(AGENT_EVENTS.DESKTOP_STATUS, this.getStatus());
        return this.getStatus();
    }

    disable() {
        this.enabled = false;
        this._pending.clear();
        Logger.info('[Desktop] Desktop Control disabled.');
        bus.emit(AGENT_EVENTS.DESKTOP_STATUS, this.getStatus());
        return this.getStatus();
    }

    setPolicy({ requireConfirmation } = {}) {
        if (typeof requireConfirmation === 'boolean') this.requireConfirmation = requireConfirmation;
        bus.emit(AGENT_EVENTS.DESKTOP_STATUS, this.getStatus());
        return this.getStatus();
    }

    isHighRisk(steps = []) {
        return steps.some(s => {
            if (s.action === 'lock_screen') return true;
            if (s.action === 'hotkey' && Array.isArray(s.keys)) {
                const combo = s.keys.map(k => String(k).toLowerCase()).join('+');
                if (DANGEROUS_HOTKEYS.has(combo)) return true;
            }
            if (s.action === 'close_window' || s.action === 'close_tab') return true;
            if (s.action === 'window_action' && String(s.mode || '').toLowerCase() === 'close') return true;
            if (s.action === 'type_text' && /password|token|secret/i.test(String(s.text || ''))) return true;
            return false;
        });
    }

    queueForConfirmation({ prompt, steps, activeWindow, summary }) {
        const id = `act_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        const item = {
            id,
            prompt,
            summary: summary || 'Execute desktop action plan',
            steps,
            activeWindow,
            highRisk: this.isHighRisk(steps),
            createdAt: Date.now(),
        };
        this._pending.set(id, item);
        bus.emit(AGENT_EVENTS.DESKTOP_PENDING, item);
        return item;
    }

    async approve(actionId) {
        const item = this._pending.get(actionId);
        if (!item) throw new Error(`Pending desktop action "${actionId}" not found or expired.`);
        this._pending.delete(actionId);
        bus.emit(AGENT_EVENTS.DESKTOP_STATUS, this.getStatus());
        return await this.executeSteps(item.steps, { prompt: item.prompt, actionId });
    }

    reject(actionId) {
        const item = this._pending.get(actionId);
        if (item) this._pending.delete(actionId);
        bus.emit(AGENT_EVENTS.DESKTOP_REJECTED, { id: actionId });
        bus.emit(AGENT_EVENTS.DESKTOP_STATUS, this.getStatus());
        return { rejected: true, id: actionId };
    }

    async executeSteps(steps, meta = {}) {
        if (!this.enabled) {
            throw new Error('Desktop Control is OFF. Enable Control first.');
        }
        if (!Array.isArray(steps) || steps.length === 0) {
            throw new Error('No desktop steps to execute.');
        }

        // Safety check against sensitive active windows before sending mouse/keys
        const activeWindow = await visualContextManager.detectActiveWindow();
        const sens = visualContextManager.permissions.checkWindowSensitive(activeWindow);
        if (sens.sensitive) {
            throw new Error(`Blocked desktop input on sensitive window: ${sens.reason}`);
        }

        bus.emit(AGENT_EVENTS.DESKTOP_EXECUTING, { actionId: meta.actionId || null, steps });
        Logger.stage('Desktop', `Executing ${steps.length} GUI action(s)...`);

        const result = await new Promise((resolve, reject) => {
            const child = spawn('python', [INPUT_SCRIPT], {
                windowsHide: true,
                env: {
                    ...process.env,
                    ARIA_DESKTOP_ACTIONS: JSON.stringify(steps),
                },
            });
            let out = '';
            let err = '';
            const timer = setTimeout(() => {
                child.kill();
                reject(new Error('Desktop input execution timed out'));
            }, 25_000);
            child.stdout.on('data', d => { out += d.toString('utf-8'); });
            child.stderr.on('data', d => { err += d.toString('utf-8'); });
            child.on('error', e => { clearTimeout(timer); reject(e); });
            child.on('close', code => {
                clearTimeout(timer);
                try {
                    const parsed = JSON.parse(out.trim().split(/\r?\n/).pop() || '{}');
                    if (parsed.ok) resolve(parsed);
                    else reject(new Error(parsed.error || err.trim() || `Exit ${code}`));
                } catch {
                    reject(new Error(err.trim() || out.trim() || `Desktop script failed (exit ${code})`));
                }
            });
        });

        const record = {
            id: meta.actionId || `exec_${Date.now()}`,
            prompt: meta.prompt || '',
            steps,
            results: result.results,
            ts: Date.now(),
        };
        this._history.push(record);
        if (this._history.length > 20) this._history.shift();
        bus.emit(AGENT_EVENTS.DESKTOP_DONE, record);
        Logger.success(`[Desktop] Completed ${steps.length} GUI action(s).`);
        return record;
    }
}

export const desktopController = new DesktopController();
export default DesktopController;
