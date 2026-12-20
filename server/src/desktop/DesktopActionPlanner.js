// server/src/desktop/DesktopActionPlanner.js
// Grounds natural-language desktop commands into structured stage pipelines and
// executable GUI actions using Windows UI Automation (in-page controls + open tabs),
// optional WinOCR fallback, and JSON-validated multi-model fallback planning.

import Logger from '../utils/Logger.js';
import { executeModelWithFallback, extractJson, MODELS } from '../layers/OutputLayer.js';
import { visualContextManager } from '../vision/index.js';
import { desktopController } from './DesktopController.js';

const ACTION_SCHEMA = `{
  "open_app":      { "action": "open_app", "app": "any installed app name", "background": false },
  "open_url":      { "action": "open_url", "url": "https://example.com", "background": false },
  "focus_window":  { "action": "focus_window", "query": "partial window title" },
  "switch_tab":    { "action": "switch_tab", "query": "partial tab title", "browser": "optional: brave|chrome|edge|firefox", "background": false },
  "close_tab":     { "action": "close_tab", "query": "optional partial tab title", "browser": "optional: brave|chrome|edge|firefox" },
  "window_action": { "action": "window_action", "query": "partial title (empty=active)", "mode": "minimize|maximize|restore|close" },
  "click_element": { "action": "click_element", "target": "exact visible label", "x": 100, "y": 200, "button": "left" },
  "double_click":  { "action": "double_click", "target": "label", "x": 100, "y": 200 },
  "right_click":   { "action": "right_click", "target": "label", "x": 100, "y": 200 },
  "type_text":     { "action": "type_text", "text": "exact text to type", "pressEnter": false },
  "hotkey":        { "action": "hotkey", "keys": ["ctrl", "s"] },
  "lock_screen":   { "action": "lock_screen" },
  "scroll":        { "action": "scroll", "direction": "down|up", "amount": 3 },
  "wait":          { "action": "wait", "ms": 500 }
}`;

const WAIT_SCHEMA = `{
  "type": "window_title" | "window_exists" | "tab_exists" | "page_ready" | "element_visible" | "url_change" | "none",
  "match": "case-insensitive substring or regex (e.g. 'brave', 'youtube', 'search', 'watch')",
  "timeoutMs": 10000
}`;

const SHARED_RULES = `ASSISTANT THINKING (ALWAYS CHOOSE THE SMARTEST, SHORTEST, MOST RELIABLE PATH — NOT A PUPPET!):
Strategy priority order (generalizes to ANY website or app):
1. REUSE_TAB: ALWAYS inspect OPEN_BROWSER_TABS first! If a matching tab/window already exists (including "private":true for incognito/private requests!), switch to it via "switch_tab" instead of opening a brand-new window or re-typing its URL.
2. DIRECT_SEARCH_URL: When searching, finding trending/latest content, or jumping to a section on ANY website (e.g. YouTube, Spotify, Google, GitHub, Reddit, Amazon, Wikipedia, StackOverflow, X, LinkedIn, Netflix, DuckDuckGo, etc.), DO NOT waste steps loading the homepage and hunting for fragile in-page search box (x,y) coordinates! Navigate directly to the site's native search/query URL via ctrl+l + type_text("https://...", pressEnter:true) (or "open_url" in non-incognito mode), URL-encoding spaces as '+' or '%20'.
3. WEB_SEARCH_FALLBACK: If a site's direct search URL format is unknown or fails to return results, search via Google/DuckDuckGo (e.g. "https://www.google.com/search?q=<site>+<query>" or "site:<domain>+<query>") and click the best matching result link.
4. KEYBOARD_SHORTCUT: When interacting inside an open app/tab, prefer reliable shortcuts over fragile pixel clicks ('/' to focus search on YouTube/GitHub/Reddit/Google/Gmail, ctrl+k or ctrl+f on Slack/Discord/VS Code/Spotify/Notion/docs, Enter to submit, ["media_play_pause"]/["media_next"]/["media_prev"] for playback).
5. UI_ELEMENT: Use exact (x,y) clicks from UI_ELEMENTS (scope="page") only when clicking a result link, play button, or form control that has no faster URL/shortcut route.

EXECUTION RULES:
1. NEVER emit "type_text" while ACTIVE_WINDOW is "Aria — Workflow Dashboard" unless the stage first opens/focuses another app/window.
2. For opening ANY desktop app (PowerPoint, Word, Excel, VS Code, Chrome, Brave, Spotify, Discord, Docker, Notepad, etc.), use "open_app" with the human display name — resolves built-in apps, Start Menu shortcuts, App Paths registry, and Store/UWP apps automatically.
3. For INCOGNITO / PRIVATE browsing:
   - First check OPEN_BROWSER_TABS for an existing matching tab with "private":true! If found, reuse it with "switch_tab".
   - Otherwise: open_app("brave"/"chrome"/"edge"), waitFor window_title matching the browser; next stage hotkey(["ctrl","shift","n"]); next stage MUST use hotkey(["ctrl","l"]) + wait(150) + type_text("https://...", pressEnter:true) — NEVER use "open_url" in incognito mode (open_url opens in the default non-private browser!).
4. If the user says "in background" / "without switching": set "background": true on switch_tab, open_app, and open_url; use global media keys (["media_play_pause"], ["media_next"], ["media_prev"]) instead of ["space"].
5. To close a tab use "close_tab" (or ["ctrl","w"] for active tab). To minimize/maximize/restore/close ANY window use "window_action".
6. To lock Windows/laptop ALWAYS use { "action": "lock_screen" } (NEVER hotkey(["win","l"]), which Windows blocks via SendInput).
7. NEVER use global ["media_play_pause"] or ["space"] to start a specific song/track — that pauses whatever other video/music is playing! Always focus/switch to the target app/tab and click its grounded Play button or track row.
8. NEVER invent placeholder coordinates like (300, 300) or (500, 500)! Use ONLY exact (x,y) coordinates present in UI_ELEMENTS / OCR_WORDS, or set "dynamic": true until the target page loads.
9. Never invent harmful commands or click CAPTCHA / "I'm not a robot" verification checkboxes — stop and report instead.`;

async function callPlannerJson(messages, signal = null, timeoutMs = 15_000) {
    // Uses dedicated DESKTOP role so heavy GUI planning prompts don't skew fast ROUTER scores
    const res = await executeModelWithFallback(messages, {
        model: MODELS.ROUTER,
        role: 'DESKTOP',
        fallbackModels: [
            'qwen/qwen4-35b-a3b',
            'nvidia/nemotron-3.5-lightning-30b-a3b',
            'thinkingmachines/inkling-2-mini',
        ],
        jsonFormat: true,
        validateJson: true,
        stream: false,
        signal,
        timeoutMs,
    });
    if (!res.text) {
        Logger.warn(`[DesktopPlanner] No valid JSON returned from any model (attempts=${res.attempts.length})`);
        return null;
    }
    if (res.fallbackUsed) {
        Logger.info(`[DesktopPlanner] Planned using fallback model: ${res.model} (${res.provider})`);
    }
    return extractJson(res.text);
}

export class DesktopActionPlanner {
    async gatherObservation(workspaceDir, existingVisualContext = null, includeOcrFallback = true) {
        const activeWindow = existingVisualContext?.activeWindow
            || await visualContextManager.detectActiveWindow();

        const [uia, browserTabs] = await Promise.all([
            desktopController.uiAutomation.getActiveWindowElements(),
            desktopController.uiAutomation.getBrowserTabs(),
        ]);

        const cleanTabs = (browserTabs.tabs || []).slice(0, 45).map(t => {
            const entry = {
                browser: t.browser,
                tab: String(t.name || '').replace(/\s*-\s*Memory usage\s*-\s*[\d.]+\s*[KMG]B/i, '').trim().slice(0, 80),
                selected: Boolean(t.isSelected),
            };
            if (t.isPrivate) entry.private = true;
            return entry;
        });

        // Prioritize inputs & meaningful in-page links (results/titles) before header buttons
        const rawEls = uia.elements || [];
        const sortedEls = [...rawEls].sort((a, b) => {
            const score = (e) => {
                if (e.scope === 'page' && (e.controlType === 'Edit' || e.controlType === 'ComboBox')) return 0;
                if (e.scope === 'page' && e.controlType === 'Hyperlink' && String(e.name || '').length >= 12 && (e.centerY || 0) > 100) return 1;
                if (e.scope === 'page' && e.controlType === 'Button') return 2;
                if (e.scope === 'chrome' && e.controlType === 'Edit') return 3;
                return 4;
            };
            return score(a) - score(b);
        });

        const uiaList = sortedEls.slice(0, 55).map(e => {
            const entry = {
                name: String(e.name || '').slice(0, 80),
                type: e.controlType,
                scope: e.scope || 'window',
                x: e.centerX,
                y: e.centerY,
            };
            if (e.value) entry.value = String(e.value).slice(0, 80);
            return entry;
        });

        let ocr = existingVisualContext?.ocr || null;
        const needsOcr = includeOcrFallback && !ocr && visualContextManager.permissions.enabled && uiaList.length < 8;
        if (needsOcr) {
            try {
                const res = await visualContextManager.runOcrOnly(workspaceDir, { explicit: true });
                ocr = res.ocr;
            } catch {}
        }

        const ocrElements = (ocr?.elements || []).slice(0, 50).map(el => ({
            text: String(el.text || '').slice(0, 60),
            x: Math.round(el.x + (el.width || 0) / 2),
            y: Math.round(el.y + (el.height || 0) / 2),
        }));

        return {
            activeWindow,
            uia,
            uiaList,
            cleanTabs,
            ocrElements,
            pageUrl: uia.pageUrl || '',
            hasDocument: Boolean(uia.hasDocument),
        };
    }

    groundSteps(steps, uiaElements = [], ocrElements = []) {
        const isNearKnownElement = (x, y, tol = 18) => {
            const nx = Number(x);
            const ny = Number(y);
            if (!Number.isFinite(nx) || !Number.isFinite(ny)) return false;
            const hitUia = (uiaElements || []).some(e =>
                Math.abs((e.centerX ?? e.x ?? -9999) - nx) <= tol &&
                Math.abs((e.centerY ?? e.y ?? -9999) - ny) <= tol
            );
            if (hitUia) return true;
            return (ocrElements || []).some(w =>
                Math.abs((w.x ?? -9999) - nx) <= tol &&
                Math.abs((w.y ?? -9999) - ny) <= tol
            );
        };

        return (Array.isArray(steps) ? steps : []).map(step => {
            if (['click_element', 'click', 'double_click', 'right_click'].includes(step.action)) {
                const target = String(step.target || '').trim();
                const uiaHit = target ? desktopController.uiAutomation.findElement(uiaElements, target) : null;
                if (uiaHit) {
                    // Always prefer live UIA coordinates over LLM-guessed (x,y)
                    return {
                        ...step,
                        x: uiaHit.centerX,
                        y: uiaHit.centerY,
                        groundedBy: 'ui-automation',
                        groundedName: uiaHit.name,
                    };
                }
                if (target) {
                    const ocrHit = (ocrElements || []).find(w =>
                        String(w.text || '').toLowerCase().includes(target.toLowerCase())
                    );
                    if (ocrHit) {
                        return { ...step, x: ocrHit.x, y: ocrHit.y, groundedBy: 'ocr' };
                    }
                }
                // Reject hallucinated/placeholder coordinates (e.g. 300,300) not near any real element!
                if (step.x !== undefined && step.y !== undefined && isNearKnownElement(step.x, step.y)) {
                    return { ...step, groundedBy: 'verified-coord' };
                }
                Logger.warn(`[DesktopPlanner] Dropped ungrounded click "${target || 'unnamed'}" @ (${step.x}, ${step.y}) — no matching element on screen.`);
                return null;
            }
            return step;
        }).filter(Boolean).filter(s => {
            if (['click_element', 'click', 'double_click', 'right_click'].includes(s.action)) {
                return Number.isFinite(Number(s.x)) && Number.isFinite(Number(s.y));
            }
            return Boolean(s.action);
        });
    }

    /**
     * One-shot flat plan (used for Ask First confirmation preview).
     */
    async buildPlan(prompt, workspaceDir, existingVisualContext = null, signal = null) {
        const obs = await this.gatherObservation(workspaceDir, existingVisualContext, true);

        const sys = `You are ARIA's Desktop Action Planner on Windows (1920x1080).
Output ONLY valid JSON:
{
  "summary": "short summary",
  "steps": [ /* ordered actions from ACTION_SCHEMA */ ]
}

ACTION_SCHEMA:
${ACTION_SCHEMA}

${SHARED_RULES}

ACTIVE_WINDOW: ${JSON.stringify({ app: obs.activeWindow?.application, title: obs.activeWindow?.title, pageUrl: obs.pageUrl })}
OPEN_BROWSER_TABS: ${JSON.stringify(obs.cleanTabs)}
UI_ELEMENTS: ${JSON.stringify(obs.uiaList)}
OCR_WORDS: ${JSON.stringify(obs.ocrElements)}`;

        const parsed = await callPlannerJson([
            { role: 'system', content: sys },
            { role: 'user', content: prompt },
        ], signal);

        const steps = this.groundSteps(parsed?.steps, obs.uia.elements || [], obs.ocrElements);
        return {
            summary: parsed?.summary || `Desktop plan for: "${prompt}"`,
            steps,
            activeWindow: obs.activeWindow,
            uiaCount: obs.uia.elements?.length || 0,
            ocrCount: obs.ocrElements.length,
            tabCount: obs.cleanTabs.length,
        };
    }

    /**
     * Builds a stored, stage-based pipeline plan with explicit waitFor loading conditions
     * and dynamic flags for in-page steps whose coordinates aren't visible yet.
     */
    async createWorkflowPlan(prompt, obs, signal = null) {
        const sys = `You are ARIA's Desktop Workflow Pipeline Architect on Windows (1920x1080).
Break the user's goal into an ordered pipeline of STAGES to be stored and executed sequentially.
Each stage runs its actions, waits dynamically until its "waitFor" condition is met (window open, page loaded, element visible, etc.), and retries/replans on error.

Output ONLY valid JSON matching:
{
  "summary": "short overall goal summary",
  "stages": [
    {
      "id": "s1",
      "name": "short stage name",
      "strategy": "reuse_tab" | "direct_search_url" | "web_search_fallback" | "keyboard_shortcut" | "ui_element",
      "dynamic": false,
      "hint": "what this stage should accomplish when grounded on the live screen",
      "actions": [ /* concrete actions from ACTION_SCHEMA, or [] when dynamic=true */ ],
      "waitFor": ${WAIT_SCHEMA},
      "onError": "retry_wait" | "replan" | "scroll_and_replan" | "stop",
      "maxRetries": 3
    }
  ]
}

IMPORTANT:
- Think like a smart human assistant, NOT a puppet! Combine steps intelligently:
  * If a matching tab (including private/incognito) is already in OPEN_BROWSER_TABS, start with "switch_tab" instead of opening a new window!
  * To search ANY website, go DIRECTLY to its search URL via ctrl+l + type_text("https://...", pressEnter:true) (or open_url if non-incognito) instead of loading the homepage and hunting for search-bar (x,y) coordinates!
- Set "dynamic": false and fill "actions" for deterministic steps that work right away (switch_tab, open_app, open_url, hotkey like ctrl+shift+n or ctrl+l + direct search URL, wait, or clicking an element ALREADY visible in UI_ELEMENTS).
- Set "dynamic": true and leave "actions": [] only for steps that depend on results that haven't loaded yet (e.g. clicking a video/song/result link on the loaded search-results page). Give a crisp "hint".
- Add realistic "waitFor" conditions so the pipeline dynamically waits for windows/pages/results to finish loading!

ACTION_SCHEMA:
${ACTION_SCHEMA}

${SHARED_RULES}

ACTIVE_WINDOW: ${JSON.stringify({ app: obs.activeWindow?.application, title: obs.activeWindow?.title, pageUrl: obs.pageUrl })}
OPEN_BROWSER_TABS: ${JSON.stringify(obs.cleanTabs)}
UI_ELEMENTS: ${JSON.stringify(obs.uiaList)}`;

        const parsed = await callPlannerJson([
            { role: 'system', content: sys },
            { role: 'user', content: prompt },
        ], signal, 25_000);

        if (!parsed || !Array.isArray(parsed.stages) || parsed.stages.length === 0) {
            return null;
        }

        const stages = parsed.stages.map((st, idx) => ({
            id: st.id || `s${idx + 1}`,
            name: String(st.name || `Stage ${idx + 1}`).slice(0, 80),
            strategy: String(st.strategy || 'ui_element'),
            strategyHint: '',
            dynamic: Boolean(st.dynamic) || !Array.isArray(st.actions) || st.actions.length === 0,
            hint: String(st.hint || st.name || prompt).slice(0, 240),
            actions: Array.isArray(st.actions) ? st.actions : [],
            waitFor: st.waitFor && typeof st.waitFor === 'object' ? st.waitFor : { type: 'none', match: '', timeoutMs: 8000 },
            onError: ['retry_wait', 'replan', 'scroll_and_replan', 'stop'].includes(st.onError) ? st.onError : 'replan',
            maxRetries: Math.min(5, Math.max(1, Number(st.maxRetries) || 3)),
            status: 'pending',
            attempts: 0,
            lastError: null,
        }));

        return {
            goal: prompt,
            summary: parsed.summary || `Desktop workflow for: "${prompt}"`,
            stages,
        };
    }

    /**
     * Grounds a dynamic stage (or recovers a failed stage) against the LIVE screen observation.
     */
    async groundStage(goal, stage, obs, history = [], lastError = null, signal = null, targetContext = null) {
        const compactHistory = history.slice(-5).map(h => ({
            stage: h.stageName,
            actions: h.actions,
            ok: h.ok,
            error: h.error || undefined,
        }));

        const sys = `You are ARIA's Desktop Stage Executor on Windows (1920x1080).
Ground the CURRENT STAGE against the LIVE screen state below.
Output ONLY valid JSON:
{
  "skip": false,
  "cannotProceed": false,
  "reason": "optional short explanation",
  "actions": [ /* 1-4 concrete actions from ACTION_SCHEMA using exact coordinates from UI_ELEMENTS */ ],
  "waitFor": ${WAIT_SCHEMA}
}
- If the stage's objective is ALREADY satisfied on screen, return {"skip":true,"reason":"...","actions":[]}.
- If blocked by a login/CAPTCHA/"I'm not a robot"/unrecoverable error, return {"cannotProceed":true,"reason":"...","actions":[]}.
- If the target item isn't visible yet (e.g. below the fold), emit {"action":"scroll","direction":"down","amount":5}.
- Never type into "Aria — Workflow Dashboard". Focus/open the target window first!

ACTION_SCHEMA:
${ACTION_SCHEMA}

${SHARED_RULES}

OVERALL_GOAL: ${goal}
PINNED_TARGET_WINDOW: ${JSON.stringify(targetContext || null)}
CURRENT_STAGE: ${JSON.stringify({ id: stage.id, name: stage.name, strategy: stage.strategy, hint: stage.hint, attempt: stage.attempts + 1 })}
STRATEGY_ESCALATION: ${stage.strategyHint || 'Choose the smartest, most reliable strategy (reuse_tab -> direct_search_url -> keyboard_shortcut -> web_search_fallback -> ui_element).'}
LAST_ERROR: ${lastError || 'none'}
ACTIVE_WINDOW: ${JSON.stringify({ app: obs.activeWindow?.application, title: obs.activeWindow?.title, pageUrl: obs.pageUrl, hasDocument: obs.hasDocument })}
OPEN_BROWSER_TABS: ${JSON.stringify(obs.cleanTabs)}
UI_ELEMENTS: ${JSON.stringify(obs.uiaList)}
OCR_WORDS: ${JSON.stringify(obs.ocrElements)}
RECENT_HISTORY: ${JSON.stringify(compactHistory)}`;

        const parsed = await callPlannerJson([
            { role: 'system', content: sys },
            { role: 'user', content: `Ground stage "${stage.name}": ${stage.hint}` },
        ], signal, 20_000);

        if (!parsed || typeof parsed !== 'object') {
            return { actions: [], error: 'Planner returned invalid JSON while grounding stage.' };
        }
        if (parsed.skip) return { skip: true, reason: parsed.reason || 'Already satisfied', actions: [] };
        if (parsed.cannotProceed) return { cannotProceed: true, reason: parsed.reason || 'Blocked on screen', actions: [] };

        const actions = this.groundSteps(parsed.actions, obs.uia.elements || [], obs.ocrElements);
        return {
            actions,
            waitFor: parsed.waitFor || stage.waitFor,
            reason: parsed.reason || '',
            error: actions.length === 0 ? 'No executable actions could be grounded from the current screen.' : null,
        };
    }
}

export const desktopActionPlanner = new DesktopActionPlanner();
export default DesktopActionPlanner;
