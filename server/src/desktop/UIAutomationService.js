// server/src/desktop/UIAutomationService.js
// Queries interactive UI elements (Buttons, Edits, Links, Menus, Tabs) on Windows via UI Automation.

import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UI_TREE_SCRIPT = path.join(__dirname, 'scripts', 'ui_tree.ps1');
const BROWSER_TABS_SCRIPT = path.join(__dirname, 'scripts', 'browser_tabs.ps1');

export class UIAutomationService {
    async _runPsScript(scriptPath, marker, env = {}, timeoutMs = 10_000) {
        const script = fs.readFileSync(scriptPath, 'utf-8');
        const stdout = await new Promise((resolve, reject) => {
            const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '-'], {
                windowsHide: true,
                env: { ...process.env, ...env },
            });
            let out = '';
            let err = '';
            const timer = setTimeout(() => {
                child.kill();
                reject(new Error(`UI Automation script timed out (${path.basename(scriptPath)})`));
            }, timeoutMs);
            child.stdout.on('data', d => { out += d.toString('utf-8'); });
            child.stderr.on('data', d => { err += d.toString('utf-8'); });
            child.on('error', e => { clearTimeout(timer); reject(e); });
            child.on('close', code => {
                clearTimeout(timer);
                if (code !== 0 && !out.trim()) reject(new Error(err.trim() || `Exit ${code}`));
                else resolve(out);
            });
            child.stdin.write(script + '\n');
            child.stdin.end();
        });

        const line = stdout.split(/\r?\n/).find(l => l.trim().startsWith(marker));
        if (!line) throw new Error(`Missing ${marker} marker from UIAutomation`);
        const jsonStr = Buffer.from(line.trim().slice(marker.length), 'base64').toString('utf-8');
        return JSON.parse(jsonStr);
    }

    async getActiveWindowElements() {
        if (process.platform !== 'win32') {
            return { ok: false, elements: [], error: 'UI Automation only supported on Windows.' };
        }
        const t0 = Date.now();
        try {
            const parsed = await this._runPsScript(UI_TREE_SCRIPT, 'ARIA_UIA_B64:');
            return { ...parsed, durationMs: Date.now() - t0 };
        } catch (err) {
            return { ok: false, elements: [], error: err.message, durationMs: Date.now() - t0 };
        }
    }

    async getBrowserTabs(browser = '') {
        if (process.platform !== 'win32') {
            return { ok: false, tabs: [], tabCount: 0, error: 'Browser tab inspection only supported on Windows.' };
        }
        const t0 = Date.now();
        try {
            const parsed = await this._runPsScript(BROWSER_TABS_SCRIPT, 'ARIA_TABS_B64:', {
                ARIA_TAB_MODE: 'list',
                ARIA_TAB_BROWSER: browser || '',
            });
            const tabs = Array.isArray(parsed.tabs) ? parsed.tabs : [];
            return { ...parsed, tabs, tabCount: tabs.length, durationMs: Date.now() - t0 };
        } catch (err) {
            return { ok: false, tabs: [], tabCount: 0, error: err.message, durationMs: Date.now() - t0 };
        }
    }

    async switchBrowserTab(query, browser = '', { background = false } = {}) {
        if (process.platform !== 'win32') {
            return { ok: false, error: 'Browser tab switching only supported on Windows.' };
        }
        const t0 = Date.now();
        try {
            const parsed = await this._runPsScript(BROWSER_TABS_SCRIPT, 'ARIA_TABS_B64:', {
                ARIA_TAB_MODE: 'switch',
                ARIA_TAB_QUERY: query || '',
                ARIA_TAB_BROWSER: browser || '',
                ARIA_TAB_BACKGROUND: background ? '1' : '0',
            });
            return { ...parsed, durationMs: Date.now() - t0 };
        } catch (err) {
            return { ok: false, error: err.message, durationMs: Date.now() - t0 };
        }
    }

    findElement(elements, query) {
        if (!Array.isArray(elements) || !query) return null;
        const q = query.toLowerCase().trim();
        return elements.find(e => (e.name || '').toLowerCase() === q)
            || elements.find(e => (e.name || '').toLowerCase().includes(q))
            || null;
    }
}

export default UIAutomationService;
