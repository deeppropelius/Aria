// server/src/desktop/DesktopPipeline.js
// Dynamic, stage-based Desktop Execution Pipeline with:
//   - Stored stage queue (Plan -> Execute -> WaitFor -> Verify -> Fallback)
//   - Dynamic loading waits (window_title, window_exists, tab_exists, page_ready, element_visible, url_change)
//   - Error-driven recovery (retry/wait, scroll-and-replan, re-observe & re-ground)
//   - Hard safety stops: 5 consecutive errors, user abort signal, or high-risk confirmation pause

import Logger from '../utils/Logger.js';
import { bus, AGENT_EVENTS } from '../core/EventBus.js';
import { desktopController } from './DesktopController.js';
import { desktopActionPlanner } from './DesktopActionPlanner.js';
import { visualContextManager } from '../vision/index.js';

const MAX_CONSECUTIVE_ERRORS = 5;
const POLL_INTERVAL_MS = 500;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

export class DesktopPipeline {
    constructor({ maxConsecutiveErrors = MAX_CONSECUTIVE_ERRORS } = {}) {
        this.maxConsecutiveErrors = maxConsecutiveErrors;
        this.activePipeline = null;
        this.history = [];
    }

    getStatus() {
        return {
            active: this.activePipeline,
            recent: this.history.slice(-5),
        };
    }

    _emitProgress(pipeline) {
        this.activePipeline = pipeline;
        bus.emit(AGENT_EVENTS.DESKTOP_STATUS, {
            ...desktopController.getStatus(),
            pipeline: {
                id: pipeline.id,
                summary: pipeline.summary,
                status: pipeline.status,
                consecutiveErrors: pipeline.consecutiveErrors,
                stages: pipeline.stages.map(s => ({
                    id: s.id,
                    name: s.name,
                    status: s.status,
                    attempts: s.attempts,
                    lastError: s.lastError,
                })),
            },
        });
    }

    async _waitForCondition(waitFor, prevObs, signal) {
        if (!waitFor || !waitFor.type || waitFor.type === 'none') {
            return { ok: true, waitedMs: 0 };
        }
        const type = String(waitFor.type).toLowerCase();
        const match = String(waitFor.match || '').trim();
        const timeoutMs = Math.min(25_000, Math.max(1_500, Number(waitFor.timeoutMs) || 10_000));
        const matcher = match ? new RegExp(match.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\|/g, '|'), 'i') : null;
        const t0 = Date.now();

        Logger.stage('DesktopPipeline', `Waiting dynamically for ${type}${match ? `("${match}")` : ''} (up to ${timeoutMs}ms)...`);

        while (Date.now() - t0 < timeoutMs) {
            if (signal?.aborted) {
                return { ok: false, aborted: true, error: 'Aborted while waiting.' };
            }

            if (type === 'tab_exists') {
                const tabs = await desktopController.uiAutomation.getBrowserTabs();
                if ((tabs.tabs || []).some(t => !matcher || matcher.test(String(t.name || '')))) {
                    return { ok: true, waitedMs: Date.now() - t0 };
                }
            } else if (type === 'window_exists') {
                const tabs = await desktopController.uiAutomation.getBrowserTabs();
                const hitTabWin = (tabs.tabs || []).some(t => !matcher || matcher.test(String(t.windowTitle || '')) || matcher.test(String(t.browser || '')));
                const uia = await desktopController.uiAutomation.getActiveWindowElements();
                if (hitTabWin || (uia.windowTitle && (!matcher || matcher.test(uia.windowTitle)))) {
                    return { ok: true, waitedMs: Date.now() - t0 };
                }
            } else {
                const uia = await desktopController.uiAutomation.getActiveWindowElements();
                const title = String(uia.windowTitle || '');
                const url = String(uia.pageUrl || '');
                const pageElements = (uia.elements || []).filter(e => e.scope === 'page');

                if (type === 'window_title') {
                    if (title && (!matcher || matcher.test(title))) {
                        return { ok: true, waitedMs: Date.now() - t0 };
                    }
                } else if (type === 'url_change') {
                    if ((url && url !== prevObs?.pageUrl) || (title && title !== prevObs?.uia?.windowTitle)) {
                        if (!matcher || matcher.test(url) || matcher.test(title)) {
                            return { ok: true, waitedMs: Date.now() - t0 };
                        }
                    }
                } else if (type === 'page_ready') {
                    const matches = !matcher || matcher.test(title) || matcher.test(url);
                    const loaded = Boolean(uia.hasDocument) && (
                        pageElements.length >= 1 ||
                        (Boolean(url) && Boolean(matcher) && matcher.test(url))
                    );
                    if (loaded && matches) {
                        await sleep(400); // brief settle for SPA hydration
                        return { ok: true, waitedMs: Date.now() - t0 };
                    }
                } else if (type === 'element_visible') {
                    const allEls = uia.elements || [];
                    const pool = uia.hasDocument
                        ? allEls.filter(e => e.scope === 'page')
                        : allEls;
                    const exactMatcher = match && match.length <= 6
                        ? new RegExp(`\\b${match.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')
                        : matcher;
                    const found = pool.some(e => !exactMatcher || exactMatcher.test(String(e.name || '')));
                    if (found) {
                        return { ok: true, waitedMs: Date.now() - t0 };
                    }
                } else {
                    return { ok: true, waitedMs: 0 };
                }
            }

            await sleep(POLL_INTERVAL_MS);
        }

        return { ok: false, error: `Timed out waiting for ${type}${match ? `("${match}")` : ''} after ${timeoutMs}ms` };
    }

    async run(prompt, ctx) {
        const signal = ctx?.signal || null;
        const workspaceDir = ctx?.workspaceDir || process.cwd();

        // Stage 0: Observe initial desktop state
        Logger.stage('DesktopPipeline', 'Observing initial desktop state & planning stages...');
        const initialObs = await desktopActionPlanner.gatherObservation(workspaceDir, ctx?.visualContext || null, true);

        // Stage 1: Create & store structured workflow pipeline
        const plan = await desktopActionPlanner.createWorkflowPlan(prompt, initialObs, signal);
        if (!plan || !plan.stages.length) {
            return 'Could not build a desktop action pipeline for that request. Please try rephrasing or make sure a model provider is available.';
        }

        const pipeline = {
            id: `pipe_${Date.now()}`,
            goal: prompt,
            summary: plan.summary,
            status: 'running',
            consecutiveErrors: 0,
            totalErrors: 0,
            executedActions: 0,
            createdAt: Date.now(),
            targetContext: null, // tracks pinned app/window/browser/tab so actions don't hit the wrong window!
            stages: plan.stages,
            log: [],
        };

        Logger.stage('DesktopPipeline', `Stored ${pipeline.stages.length} stage(s): ${pipeline.stages.map((s, i) => `${i + 1}. ${s.name}`).join(' → ')}`);
        this._emitProgress(pipeline);

        for (let idx = 0; idx < pipeline.stages.length; idx++) {
            const stage = pipeline.stages[idx];

            while (stage.status !== 'done' && stage.status !== 'skipped') {
                if (signal?.aborted) {
                    pipeline.status = 'aborted';
                    this._finalize(pipeline);
                    return `Desktop pipeline aborted at stage ${idx + 1}/${pipeline.stages.length} (${stage.name}).`;
                }

                if (pipeline.consecutiveErrors >= this.maxConsecutiveErrors) {
                    pipeline.status = 'failed';
                    this._finalize(pipeline);
                    return `Desktop pipeline stopped after ${this.maxConsecutiveErrors} consecutive errors at stage **${stage.name}**.\nLast error: ${stage.lastError || 'unknown'}`;
                }

                stage.status = 'running';
                this._emitProgress(pipeline);
                const stageT0 = Date.now();
                Logger.stage('DesktopPipeline', `Stage ${idx + 1}/${pipeline.stages.length} [${stage.name}] (attempt ${stage.attempts + 1}/${stage.maxRetries})`);

                let obs = await desktopActionPlanner.gatherObservation(workspaceDir, null, true);
                let actionsToRun = stage.actions;
                let waitFor = stage.waitFor;

                // Ground dynamically when actions aren't fixed yet OR when retrying after failure
                if (stage.dynamic || actionsToRun.length === 0 || stage.attempts > 0) {
                    const grounded = await desktopActionPlanner.groundStage(
                        prompt,
                        stage,
                        obs,
                        pipeline.log,
                        stage.lastError,
                        signal,
                        pipeline.targetContext
                    );
                    if (grounded.skip) {
                        stage.status = 'skipped';
                        stage.lastError = null;
                        pipeline.consecutiveErrors = 0;
                        Logger.info(`[DesktopPipeline] Stage ${idx + 1} skipped: ${grounded.reason}`);
                        pipeline.log.push({ stageId: stage.id, stageName: stage.name, actions: [], ok: true, skipped: true });
                        this._emitProgress(pipeline);
                        break;
                    }
                    if (grounded.cannotProceed) {
                        pipeline.status = 'paused';
                        stage.status = 'failed';
                        stage.lastError = grounded.reason;
                        this._finalize(pipeline);
                        return `Paused at stage **${stage.name}**: ${grounded.reason}`;
                    }
                    if (grounded.error || grounded.actions.length === 0) {
                        const errMsg = grounded.error || 'No actions grounded';
                        const handled = await this._handleStageError(pipeline, stage, errMsg, signal);
                        if (!handled) {
                            pipeline.status = 'failed';
                            this._finalize(pipeline);
                            return `Desktop pipeline failed at stage **${stage.name}**: ${errMsg}`;
                        }
                        continue;
                    }
                    actionsToRun = grounded.actions;
                    waitFor = grounded.waitFor || waitFor;
                    stage.actions = actionsToRun;
                }

                // Safety gate: pause before any high-risk step discovered dynamically
                if (desktopController.isHighRisk(actionsToRun)) {
                    pipeline.status = 'awaiting_confirmation';
                    const pending = desktopController.queueForConfirmation({
                        prompt,
                        steps: actionsToRun,
                        activeWindow: obs.activeWindow,
                        summary: `${stage.name} (${pipeline.summary})`,
                    });
                    this._finalize(pipeline);
                    const lines = actionsToRun.map((s, i) => `${i + 1}. \`${s.action}\` ${JSON.stringify(s)}`).join('\n');
                    return `Paused for confirmation at stage **${stage.name}**:\n\n**${pending.summary}**\n${lines}\n\nClick **Approve & Run** to continue.`;
                }

                // Target-window verification: before clicking/typing/hotkeys inside a previously pinned window/tab,
                // confirm it is STILL focused so we never click or pause another window/video!
                const needsTargetPin = actionsToRun.some(a =>
                    ['click', 'click_element', 'double_click', 'right_click', 'type_text', 'hotkey'].includes(a.action) &&
                    !(a.action === 'hotkey' && Array.isArray(a.keys) && a.keys.map(k => String(k).toLowerCase()).join('+') === 'win+l')
                );
                const stageSwitchesTarget = actionsToRun.some(a =>
                    ['switch_tab', 'open_app', 'focus_window', 'open_url'].includes(a.action)
                );
                if (pipeline.targetContext && needsTargetPin && !stageSwitchesTarget) {
                    const liveWin = await visualContextManager.detectActiveWindow();
                    const liveTitle = String(liveWin?.title || '').toLowerCase();
                    const liveApp = String(liveWin?.application || '').toLowerCase();
                    const pinApp = String(pipeline.targetContext.browser || pipeline.targetContext.app || '').toLowerCase();
                    const pinToken = String(pipeline.targetContext.tab || pipeline.targetContext.windowTitle || '').split(/[-–|]/)[0].trim().toLowerCase();
                    const appMatches = !pinApp || liveApp.includes(pinApp) || liveTitle.includes(pinApp);
                    const titleMatches = !pinToken || pinToken.length < 3 || liveTitle.includes(pinToken);
                    if (!appMatches || !titleMatches) {
                        Logger.warn(
                            `[DesktopPipeline] Active window drifted to "${liveWin?.application}: ${liveWin?.title}" ` +
                            `(expected "${pipeline.targetContext.tab || pipeline.targetContext.windowTitle}") — refocusing before running stage.`
                        );
                        try {
                            if (pipeline.targetContext.tab && pipeline.targetContext.browser) {
                                await desktopController.executeSteps([{
                                    action: 'switch_tab',
                                    query: pipeline.targetContext.tab,
                                    browser: pipeline.targetContext.browser,
                                }], { prompt: 'refocus pinned tab' });
                            } else if (pipeline.targetContext.windowTitle || pinApp) {
                                await desktopController.executeSteps([{
                                    action: 'focus_window',
                                    query: pinToken || pinApp,
                                }], { prompt: 'refocus pinned window' });
                            }
                            await sleep(300);
                            obs = await desktopActionPlanner.gatherObservation(workspaceDir, null, true);
                            // Re-ground click coordinates after refocusing so clicks never land on stale coords
                            if (actionsToRun.some(a => ['click', 'click_element', 'double_click', 'right_click'].includes(a.action))) {
                                actionsToRun = desktopActionPlanner.groundSteps(actionsToRun, obs.uia.elements || [], obs.ocrElements);
                                if (actionsToRun.length === 0) {
                                    throw new Error(`Target refocused, but click target could not be grounded on "${obs.activeWindow?.title}".`);
                                }
                            }
                        } catch (refErr) {
                            const handled = await this._handleStageError(pipeline, stage, refErr.message, signal);
                            if (!handled) {
                                pipeline.status = 'failed';
                                this._finalize(pipeline);
                                return `Desktop pipeline stopped at stage **${stage.name}**: could not keep focus on target window (${refErr.message})`;
                            }
                            continue;
                        }
                    }
                }

                // Execute actions
                try {
                    Logger.toolCall('DesktopPipeline', `${stage.name} → ${JSON.stringify(actionsToRun)}`);
                    const execRes = await desktopController.executeSteps(actionsToRun, { prompt });
                    pipeline.executedActions += actionsToRun.length;
                    ctx?.recordToolCall?.(`desktop:${stage.id}`, actionsToRun, execRes.results);

                    // Pin the target window/tab after any switch/open/focus action so later stages know their workspace
                    const resultsArr = Array.isArray(execRes.results) ? execRes.results : [];
                    for (let ri = 0; ri < actionsToRun.length; ri++) {
                        const act = actionsToRun[ri];
                        const r = resultsArr[ri] || {};
                        if (act.action === 'switch_tab' && r.ok) {
                            pipeline.targetContext = {
                                browser: r.browser || act.browser || '',
                                tab: r.tab || act.query || '',
                                windowTitle: r.tab || act.query || '',
                                app: r.browser || act.browser || '',
                            };
                            Logger.info(`[DesktopPipeline] Pinned target tab: [${pipeline.targetContext.browser}] "${pipeline.targetContext.tab}"`);
                        } else if (act.action === 'open_app' && r.ok && !act.background) {
                            pipeline.targetContext = {
                                browser: '',
                                tab: '',
                                windowTitle: r.launched || act.app || '',
                                app: r.launched || act.app || '',
                            };
                            Logger.info(`[DesktopPipeline] Pinned target app: "${pipeline.targetContext.app}"`);
                        } else if (act.action === 'focus_window' && r.ok) {
                            pipeline.targetContext = {
                                browser: pipeline.targetContext?.browser || '',
                                tab: '',
                                windowTitle: r.title || act.query || '',
                                app: r.title || act.query || '',
                            };
                            Logger.info(`[DesktopPipeline] Pinned target window: "${pipeline.targetContext.windowTitle}"`);
                        }
                    }

                    // Dynamic loading wait condition
                    stage.status = 'waiting';
                    this._emitProgress(pipeline);
                    const waitRes = await this._waitForCondition(waitFor, obs, signal);
                    if (!waitRes.ok) {
                        if (waitRes.aborted) {
                            pipeline.status = 'aborted';
                            this._finalize(pipeline);
                            return `Desktop pipeline aborted while waiting on **${stage.name}**.`;
                        }
                        // Waiting timed out: treat as recoverable error (re-observe & retry/wait)
                        const handled = await this._handleStageError(pipeline, stage, waitRes.error, signal);
                        if (!handled) {
                            pipeline.status = 'failed';
                            this._finalize(pipeline);
                            return `Desktop pipeline stopped at stage **${stage.name}**: ${waitRes.error}`;
                        }
                        continue;
                    }

                    // Refresh pinned tab/window title after successful navigation
                    if (pipeline.targetContext && waitFor?.type && waitFor.type !== 'none') {
                        const afterWin = await visualContextManager.detectActiveWindow({ forceRefresh: true }).catch(() => null);
                        if (afterWin?.title) {
                            pipeline.targetContext.windowTitle = afterWin.title;
                            if (pipeline.targetContext.browser) {
                                pipeline.targetContext.tab = afterWin.title.replace(/\s*-\s*(Brave|Google Chrome|Microsoft Edge|Firefox).*$/i, '').trim();
                            }
                        }
                    }

                    stage.status = 'done';
                    stage.lastError = null;
                    pipeline.consecutiveErrors = 0; // reset consecutive error streak on progress!
                    pipeline.log.push({ stageId: stage.id, stageName: stage.name, actions: actionsToRun, ok: true });
                    Logger.success(`[DesktopPipeline] Stage ${idx + 1}/${pipeline.stages.length} DONE (${Date.now() - stageT0}ms)`);
                    this._emitProgress(pipeline);
                } catch (err) {
                    const handled = await this._handleStageError(pipeline, stage, err.message, signal);
                    if (!handled) {
                        pipeline.status = 'failed';
                        this._finalize(pipeline);
                        return `Desktop pipeline failed at stage **${stage.name}**: ${err.message}`;
                    }
                }
            }
        }

        pipeline.status = 'completed';
        this._finalize(pipeline);
        const completedCount = pipeline.stages.filter(s => s.status === 'done' || s.status === 'skipped').length;
        return `Completed desktop pipeline (${completedCount}/${pipeline.stages.length} stages, ${pipeline.executedActions} action(s)): ${pipeline.summary}`;
    }

    async _handleStageError(pipeline, stage, errMsg, signal) {
        stage.attempts += 1;
        stage.lastError = errMsg;
        pipeline.consecutiveErrors += 1;
        pipeline.totalErrors += 1;
        pipeline.log.push({ stageId: stage.id, stageName: stage.name, actions: stage.actions, ok: false, error: errMsg });

        Logger.warn(
            `[DesktopPipeline] Error ${pipeline.consecutiveErrors}/${this.maxConsecutiveErrors} on [${stage.name}] ` +
            `(attempt ${stage.attempts}/${stage.maxRetries}): ${errMsg} | fallback=${stage.onError}`
        );

        if (pipeline.consecutiveErrors >= this.maxConsecutiveErrors) return false;
        if (stage.onError === 'stop') return false;
        if (stage.attempts >= stage.maxRetries) return false;
        if (signal?.aborted) return false;

        stage.status = 'retrying';
        this._emitProgress(pipeline);

        // Adaptive fallback backoff + strategy escalation based on error type
        if (/no actions grounded|coordinates|not found.*element|search/i.test(errMsg)) {
            if (stage.attempts === 1) {
                stage.strategyHint = 'Avoid fragile (x,y) search-box clicks! Use ctrl+l with a direct search URL for the site (e.g. site native search URL) OR a keyboard shortcut ("/" or "ctrl+k").';
            } else {
                stage.strategyHint = 'Use WEB_SEARCH_FALLBACK: navigate via ctrl+l to https://www.google.com/search?q=<site>+<query> (or DuckDuckGo) and click the best matching result link.';
            }
            stage.dynamic = true;
            stage.actions = [];
            Logger.info(`[DesktopPipeline] Escalating strategy on [${stage.name}] (attempt ${stage.attempts}): ${stage.strategyHint}`);
            await sleep(700);
        } else if (/not found|timed out waiting|not open|no visible window/i.test(errMsg)) {
            Logger.info(`[DesktopPipeline] Window/page not ready — waiting 1.5s before retry...`);
            await sleep(1500);
        } else if (/refused to type into aria/i.test(errMsg)) {
            stage.strategyHint = 'Target window is not focused! First switch_tab, focus_window, or open_app before typing anything.';
            stage.dynamic = true;
            stage.actions = [];
            await sleep(400);
        } else if (stage.onError === 'scroll_and_replan') {
            try {
                await desktopController.executeSteps([{ action: 'scroll', direction: 'down', amount: 5 }], { prompt: 'fallback scroll' });
            } catch {}
            stage.dynamic = true;
            stage.actions = [];
            await sleep(600);
        } else {
            // Re-observe & re-ground on next attempt with strategy escalation
            stage.strategyHint = 'Previous approach failed — prefer direct URLs, reuse_tab, or keyboard shortcuts instead of repeating the same click.';
            stage.dynamic = true;
            await sleep(1000);
        }
        return true;
    }

    _finalize(pipeline) {
        pipeline.finishedAt = Date.now();
        this.history.push(pipeline);
        if (this.history.length > 10) this.history.shift();
        this._emitProgress(pipeline);
        this.activePipeline = null;
    }
}

export const desktopPipeline = new DesktopPipeline();
export default DesktopPipeline;
