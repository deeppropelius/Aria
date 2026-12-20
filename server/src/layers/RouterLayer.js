// src/layers/RouterLayer.js
// Stage 3 — Pre-router (zero-latency JS) + LLM Router with confidence scoring + multi-intent detection

import Logger            from '../utils/Logger.js';
import { bus, AGENT_EVENTS } from '../core/EventBus.js';
import { routerModel, extractJson, MODELS } from './OutputLayer.js';
import { pluginManager } from '../plugins/PluginManager.js';

// ── Fast-track: JS version check patterns ──────────────────────────────────
const TOOL_VERSION_CMDS = {
    python: 'python --version',   python3: 'python3 --version',
    js: 'node --version',         javascript: 'node --version',
    typescript: 'tsc --version',  ts: 'tsc --version',
    node: 'node --version',       nodejs: 'node --version',
    ruby: 'ruby --version',       php: 'php --version',
    java: 'java --version',       go: 'go version',
    rust: 'rustc --version',      rustc: 'rustc --version',
    cargo: 'cargo --version',     gcc: 'gcc --version',
    perl: 'perl --version',       swift: 'swift --version',
    npm: 'npm --version',         npx: 'npx --version',
    pip: 'pip --version',         pip3: 'pip3 --version',
    yarn: 'yarn --version',       pnpm: 'pnpm --version',
    git: 'git --version',         docker: 'docker --version',
    ollama: 'ollama --version',   winget: 'winget --version',
    choco: 'choco --version',     scoop: 'scoop --version',
    powershell: 'pwsh --version', curl: 'curl --version',
    wget: 'wget --version',
};

const NON_TOOL_FORMATS = ['json', 'xml', 'yaml', 'yml', 'csv', 'html', 'css', 'txt', 'markdown', 'md'];

function detectVersionCheck(prompt) {
    const p = prompt.toLowerCase().trim();
    if (/^(hi|hello|hey|ok|okay|thanks|bye|what is|tell me about)/i.test(p)) return null;
    if (!/version|installed|available|exists?|\bdo i have\b|\bcheck\b|-v\b|--version\b|which\b|where is/i.test(p)) return null;

    for (const fmt of NON_TOOL_FORMATS) {
        if (new RegExp(`\\b${fmt}\\b`).test(p)) {
            return makeRoute('reactive', 'low', `non_tool_check{${fmt}}`,
                `Explain that ${fmt.toUpperCase()} is a data format/spec, not a software runtime with a version.`, 0.95);
        }
    }
    for (const [tool, cmd] of Object.entries(TOOL_VERSION_CMDS)) {
        if (new RegExp(`\\b${tool}\\b`).test(p)) {
            Logger.debug(`[PreRouter] Fast-track: ${tool} → terminal`);
            return makeRoute('terminal', 'low', `cmd_run{${cmd}}`, `DIRECT_CMD:${cmd}`, 0.99);
        }
    }
    return null;
}

function detectDocumentIntent(prompt) {
    const p = prompt.toLowerCase();
    const isDocKeyword = /\b(docx|pdf|doc|documents?|report|manual|handbook|guide|documentation|booklet|brief|paper|papers)\b/i.test(p);
    const isCreationKeyword = /\b(create|write|generate|build|make|compile|draft|produce)\b/i.test(p);
    if (isDocKeyword && isCreationKeyword) {
        return makeRoute('document', 'high', 'document_generation', 'Plan, structure, and generate a detailed document section by section.', 0.99);
    }
    return null;
}

function detectComplexIntent(prompt) {
    const p = prompt.toLowerCase();
    const isCoding = /\b(create|write|generate|build|code|script|download|install|make)\b/i.test(p);
    const hasTarget = /\b(file|script|code|app|component|docx|pdf|project|folder|dir|plugin|backend|frontend)\b/i.test(p);
    
    // Skip if it is a document (docx, pdf, document) so that detectDocumentIntent takes priority
    if (/\b(docx|pdf|doc|documents?|report|manual|handbook|guide|documentation)\b/i.test(p)) {
        return null;
    }
    
    if (isCoding && hasTarget) {
        return makeRoute('complex', 'high', 'autonomous_coding', 'Execute the user request by writing files and running necessary commands.', 0.99);
    }
    return null;
}

function detectBugOrComplaint(prompt) {
    const p = prompt.toLowerCase().trim();
    if (/\b(not|no|fail|failed|error|bug|issue|broken|won't|wont|cannot|can't|unable)\b/i.test(p) &&
        /\b(image|picture|diagram|photo|illustration|drawing|generation|generate|create|make|work|working)\b/i.test(p)) {
        return makeRoute('reactive', 'low', 'complaint_or_issue', 'Address the issue or complaint from the user about image generation not working.', 0.99);
    }
    return null;
}

function detectImageIntent(prompt) {
    const p = prompt.toLowerCase().trim();
    
    // Skip if it contains docx/report keywords so document mode takes priority
    if (/\b(docx|pdf|doc|documents?|report|manual|handbook|guide|documentation)\b/i.test(p)) {
        return null;
    }

    // Exclude complaints or questions about image generation
    if (/\b(not|no|stop|why|failed|error|bug|issue|fail|broken|won't|wont|cannot|can't)\b/i.test(p)) {
        return null;
    }

    const isImageKeyword = /\b(image|picture|diagram|photo|illustration|drawing|concept chart)\b/i.test(p);
    const isCreationKeyword = /\b(create|write|generate|build|make|draw|compile|paint|render|show)\b/i.test(p);
    
    // Pattern like "image of...", "photo of...", "picture of..."
    const isImageOfPattern = /\b(image|picture|diagram|photo|illustration|drawing|concept chart)\s+of\b/i.test(p);
    
    // Starting with draw/paint/render
    const isDrawStart = /^(draw|paint|render)\b/i.test(p);

    if ((isImageKeyword && isCreationKeyword) || isImageOfPattern || isDrawStart) {
        const cleanPrompt = prompt.replace(/\b(please|can u|can you|generate|create|make|draw|paint|render|show|compile|write|a|an)\b/gi, '').trim();
        return makeRoute('feature', 'low', 'image_generation', 'Generate a standalone image.', 0.99, 'generate_image', { prompt: cleanPrompt || prompt });
    }
    return null;
}

function detectDesktopActionIntent(prompt) {
    const p = prompt.toLowerCase().trim();
    if (/^(how\s+(?:do|to|can)|what\s+(?:is|are)|why\s+)/i.test(p)) return null;

    // Explicit desktop GUI verbs: click/tap/type/press/scroll/focus/open desktop app or browser tabs
    const isClick = /\b(click|double click|right click|tap|press button)\b/i.test(p);
    const isType = /\b(type|enter text|write in|write inside)\b/i.test(p) && !/\b(file|script|code|docx|pdf|report)\b/i.test(p);
    const isHotkey = /\b(press|hit)\s+(ctrl|alt|shift|win|enter|escape|tab|f[1-9]|f1[0-2])\b/i.test(p);
    const isScroll = /\bscroll\s+(up|down|top|bottom)\b/i.test(p);
    const isOpenApp = /\b(open|launch|start|focus|switch to)\s+(?:the\s+)?(notepad|calculator|calc|paint|mspaint|explorer|chrome|edge|brave|vscode|vs code|visual studio code|terminal|cmd|powershell|spotify|discord|slack|whatsapp|postman)\b/i.test(p);
    const isOpenWebsiteOrUrl =
        /\b(open|launch|go to|visit|navigate to)\s+(?:https?:\/\/\S+|[a-z0-9-]+\.(com|org|net|io|dev|ai|in|co|app)\b|[\w\s.-]+\s+web\b)/i.test(p) &&
        !/\b(file|folder|dir|directory|project|repo|report|docx|pdf)\b/i.test(p);
    const isTabOrWindowCmd =
        /\b(open|create|make|start|close|minimize|maximize|restore|hide|switch to|go to|reopen|duplicate|pin|mute|refresh|reload|play|pause|resume)\s+(?:a\s+|an\s+|the\s+|this\s+|from\s+)?(?:new\s+|next\s+|previous\s+|prev\s+|current\s+)?(tab|tabs|window|app|music|song|track)\b/i.test(p) ||
        /\b(what|which|list|show|see)\b.*\b(open\s+)?tabs?\b/i.test(p) ||
        /\bfrom\s+[\w\s.-]+\s+tab\b/i.test(p) ||
        /\b(close|minimize|maximize|restore)\s+(?:the\s+|my\s+)?[a-z0-9][a-z0-9\s.-]{1,30}$/i.test(p) ||
        /\bin (?:the )?background\b/i.test(p) ||
        /\b(new tab|close tab|next tab|previous tab|reopen tab|in this (?:tab )?group|tab group|address bar|url bar|reload page|refresh page|go back|go forward|minimize window|maximize window|play music|pause music|next song|previous song)\b/i.test(p);
    const isBrowserSearch =
        /\b(search|look up|open|go to)\b.*\b(in|on)\s+(chrome|edge|brave|browser|this tab|new tab|this group|the address bar)\b/i.test(p);
    const isLockScreen =
        /\b(lock)\s+(?:my\s+|the\s+|this\s+)?(laptop|pc|computer|screen|windows|desktop|workstation|system)\b/i.test(p);

    if (isClick || isType || isHotkey || isScroll || isOpenApp || isOpenWebsiteOrUrl || isTabOrWindowCmd || isBrowserSearch || isLockScreen) {
        return makeRoute('desktop', 'low', 'desktop_gui_action',
            'Plan and execute grounded desktop GUI actions with safety checks and user confirmation.', 0.99);
    }
    return null;
}

function detectScreenQuestion(prompt, visualContext) {
    if (!visualContext) return null;
    const p = prompt.toLowerCase();
    if (/\b(on my screen|see my screen|look at my screen|visible on|what's on|whats on|active window|current window|screen error|wrong with my code)\b/i.test(p)) {
        return makeRoute('reactive', 'low', 'screen_awareness_query',
            'Answer using the [Screen Awareness / Visual Context] (active window, visual summary, and OCR text) provided in the system context.', 0.99);
    }
    return null;
}

function makeRoute(mode, complexity, intent, extraPrompt, confidence = 0.75, featureName = null, featureParams = {}) {
    return { mode, complexity, intent, extraPrompt, confidence, featureName, featureParams, subTasks: [] };
}

// ── Router response normalizer ─────────────────────────────────────────────
function normalizeRouterResponse(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const normalized = {};

    normalized.intent      = raw.message_summary || raw.message || raw.reason || raw.intent || raw.summary || 'interaction';
    normalized.confidence  = typeof raw.confidence === 'number' ? Math.max(0, Math.min(1, raw.confidence)) : 0.7;

    let comp = (raw.complexity || raw.level || 'low').toString().toLowerCase();
    normalized.complexity  = comp.includes('high') ? 'high' : 'low';

    let target = (raw.target_model || raw.mode || raw.model || raw.target || 'reactive').toString().toLowerCase();
    if (target.includes('desktop') || target.includes('gui'))             normalized.mode = 'desktop';
    else if (target.includes('complex') || target.includes('high'))          normalized.mode = 'complex';
    else if (target.includes('document') || target.includes('docx') || target.includes('pdf')) normalized.mode = 'document';
    else if (target.includes('terminal') || target.includes('shell'))   normalized.mode = 'terminal';
    else if (target.includes('feature') || target.includes('plugin'))   normalized.mode = 'feature';
    else                                                                 normalized.mode = 'reactive';

    normalized.extraPrompt  = raw.extra_prompt || raw.extraPrompt || raw['extra prompt'] || raw.prompt || '';

    const fm = raw.feature_metadata || {};
    normalized.featureName   = fm.name  || raw.feature_name  || null;
    normalized.featureParams = fm.params || raw.feature_params || {};

    if (normalized.mode === 'complex' || normalized.mode === 'document') normalized.complexity = 'high';

    // Multi-intent: if router returns sub_tasks array
    normalized.subTasks = Array.isArray(raw.sub_tasks) ? raw.sub_tasks : [];
    
    // Automatically switch to subagent orchestration if multiple tasks exist
    if (normalized.subTasks.length > 1 && normalized.mode !== 'terminal' && normalized.mode !== 'feature') {
        normalized.mode = 'subagent';
    }

    // Force fallback: If mode is feature, but featureName is null/undefined/empty/"null"
    if (normalized.mode === 'feature' && (!normalized.featureName || normalized.featureName === 'null')) {
        const intentLower = normalized.intent.toLowerCase();
        const extraLower = normalized.extraPrompt.toLowerCase();
        
        if (intentLower.includes('image') || intentLower.includes('picture') || intentLower.includes('draw') || intentLower.includes('diagram') ||
            extraLower.includes('image') || extraLower.includes('picture') || extraLower.includes('draw') || extraLower.includes('diagram')) {
            normalized.featureName = 'generate_image';
            if (!normalized.featureParams || !normalized.featureParams.prompt) {
                normalized.featureParams = { prompt: normalized.extraPrompt || 'image' };
            }
        } else if (intentLower.includes('search') || intentLower.includes('web') || intentLower.includes('google') ||
                   extraLower.includes('search') || extraLower.includes('web') || extraLower.includes('google')) {
            normalized.featureName = 'websearch';
            if (!normalized.featureParams || !normalized.featureParams.query) {
                normalized.featureParams = { query: normalized.extraPrompt || 'web search' };
            }
        }
    }

    return normalized;
}

function validateRoute(r) {
    if (!r || typeof r !== 'object') return false;
    return (
        ['reactive','complex','terminal','feature','subagent','document','desktop'].includes(r.mode) &&
        ['low','high'].includes(r.complexity) &&
        typeof r.intent === 'string'
    );
}

// ── Main LLM Router ─────────────────────────────────────────────────────────
export class RouterLayer {
    get name() { return 'RouterLayer'; }

    async process(ctx) {
        Logger.stage('RouterLayer', 'Routing prompt...');

        // 1. Pre-router — zero LLM latency
        const preRoute = detectDesktopActionIntent(ctx.enrichedPrompt) || detectScreenQuestion(ctx.enrichedPrompt, ctx.visualContext) || detectBugOrComplaint(ctx.enrichedPrompt) || detectDocumentIntent(ctx.enrichedPrompt) || detectVersionCheck(ctx.enrichedPrompt) || detectComplexIntent(ctx.enrichedPrompt) || detectImageIntent(ctx.enrichedPrompt);
        if (preRoute) {
            ctx.routeDecision = preRoute;
            bus.emit(AGENT_EVENTS.PRE_ROUTER_HIT, { route: preRoute });
            this._log(preRoute);
            return;
        }

        // 2. LLM Router
        const pluginDesc  = pluginManager.getRouterDescription();
        const pluginNames = pluginManager.getNames().join(', ');

        let sys = `You are a metadata-driven JSON routing orchestrator for Aria, a local AI agent.
Output ONLY a single valid JSON object matching the schema below. No extra text, no markdown.

JSON SCHEMA:
{
  "message_summary": "brief_intent_label",
  "complexity": "low" | "high",
  "target_model": "reactive" | "complex" | "terminal" | "feature" | "document" | "desktop",
  "extra_prompt": "extracted topic or instruction",
  "confidence": 0.0-1.0,
  "feature_metadata": { "name": null | "${pluginNames}", "params": {} },
  "sub_tasks": []
}

PLUGINS:
${pluginDesc}

CLASSIFICATION RULES:
1. target_model:
   - "reactive" → greetings, general questions, chatting, status checks.
   - "desktop" → open/launch ANY desktop app (VS Code, Spotify, Discord, Notepad, etc.), open ANY website/URL (WhatsApp Web, YouTube, GitHub, etc.), switch/focus windows or tabs, click/type/scroll on screen.
   - "feature" → user requests a standalone tool/plugin (e.g. "generate a picture", "search wikipedia"). Set feature_metadata.name.
   - "document" → create/generate reports, manuals, docx/pdf files.
   - "complex" → write scripts, write code files, build projects.
   - "terminal" → run shell/CLI commands directly (e.g. npm/git/python/dir).
2. complexity:
   - "low" → greetings, single commands, opening apps/websites, basic questions, quick feature runs.
   - "high" → writing files, document compiling, multiple tasks.
3. sub_tasks:
   - ONLY specify non-empty sub_tasks if the user explicitly asks to perform MULTIPLE distinct tasks (e.g., "write a script AND run it"). Otherwise, keep it as [].

EXAMPLES:

User: "hi"
JSON:
{
  "message_summary": "greetings",
  "complexity": "low",
  "target_model": "reactive",
  "extra_prompt": "",
  "confidence": 1.0,
  "feature_metadata": { "name": null, "params": {} },
  "sub_tasks": []
}

User: "whats my name"
JSON:
{
  "message_summary": "name_query",
  "complexity": "low",
  "target_model": "reactive",
  "extra_prompt": "",
  "confidence": 1.0,
  "feature_metadata": { "name": null, "params": {} },
  "sub_tasks": []
}

User: "can u generate a image of a neural network"
JSON:
{
  "message_summary": "image_generation",
  "complexity": "low",
  "target_model": "feature",
  "extra_prompt": "",
  "confidence": 1.0,
  "feature_metadata": { "name": "generate_image", "params": { "prompt": "neural network diagram" } },
  "sub_tasks": []
}

User: "create a docx file on AI"
JSON:
{
  "message_summary": "document_generation",
  "complexity": "high",
  "target_model": "document",
  "extra_prompt": "AI",
  "confidence": 1.0,
  "feature_metadata": { "name": null, "params": {} },
  "sub_tasks": []
}
`;

        if (ctx.history && ctx.history.length > 0) {
            const recent = ctx.history.slice(-4).map(m => `${m.role}: ${m.content}`).join('\n');
            sys += `\n\n=== RECENT CONVERSATION HISTORY ===\n${recent}\n\nUse this history context to understand what the user is referring to (e.g. follow-up requests like "something else", "make it blue", or pronouns like "it", "that", "those").`;
        }

        const msgs  = [{ role: 'system', content: sys }, { role: 'user', content: ctx.enrichedPrompt }];

        let raw    = await routerModel(msgs, true, ctx.signal);
        let parsed = normalizeRouterResponse(extractJson(raw));

        // Only retry if the model returned non-empty text with invalid schema.
        // If raw is null, executeModelWithFallback already exhausted every candidate.
        if (raw && !validateRoute(parsed) && !ctx.signal?.aborted) {
            Logger.warn('[RouterLayer] Invalid schema, retrying...');
            raw    = await routerModel(msgs, true, ctx.signal);
            parsed = normalizeRouterResponse(extractJson(raw));
        }

        if (!validateRoute(parsed)) {
            Logger.warn('[RouterLayer] Fallback to reactive');
            parsed = makeRoute('reactive', 'low', 'fallback',
                `Answer helpfully. User said: "${ctx.enrichedPrompt}"`, 0.5);
        }

        // Low confidence — add clarification hint
        if (parsed.confidence < 0.6 && !parsed.extraPrompt.includes('clarify')) {
            Logger.warn(`[RouterLayer] Low confidence (${parsed.confidence.toFixed(2)}) — adding clarification hint`);
            bus.emit(AGENT_EVENTS.LOW_CONFIDENCE, { confidence: parsed.confidence, intent: parsed.intent });
        }

        ctx.routeDecision = parsed;
        this._log(parsed);
        bus.emit(AGENT_EVENTS.ROUTE_DECIDED, { route: parsed });
    }

    _log(r) {
        Logger.stage('RouterLayer',
            `→ \x1b[1m${r.mode.toUpperCase()}\x1b[0m | ${r.complexity.toUpperCase()} | intent: ${r.intent} | confidence: ${(r.confidence || 0).toFixed(2)}`
        );
        if (r.extraPrompt) Logger.debug(`[Router extraPrompt] "${r.extraPrompt}"`);
    }
}

export default RouterLayer;
