# -*- coding: utf-8 -*-
"""
generate_diagrams.py
Generates publication-quality architectural diagrams for Chapter 5:
- Figure 5.1: System Architecture Diagram
- Figure 5.2: UML Use Case Diagram
- Figure 5.3: Context-Level Data Flow Diagram (DFD Level 0)
- Figure 5.4: Level 1 Data Flow Diagram (The 6 Pipeline Stages)
- Figure 5.5: Level 2 Data Flow Diagram (Execution Layer Decomposition)
- Figure 5.6: Interaction Sequence Diagram (Multi-Turn Execution & Reflection)
- Figure 5.7: State Transition Diagram (Agent Finite State Machine)
"""

import os
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, Circle, Arrow, Rectangle
import matplotlib.lines as mlines

OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "diagrams")
os.makedirs(OUT_DIR, exist_ok=True)

# ---------------------------------------------------------------------------
# 1. System Architecture Diagram (Figure 5.1)
# ---------------------------------------------------------------------------
def create_system_architecture():
    fig, ax = plt.subplots(figsize=(10, 6.5), dpi=300)
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 100)
    ax.axis('off')
    
    # Title
    ax.text(50, 96, "ARIA: Multi-Tiered System Architecture", fontsize=14, fontweight='bold', ha='center', color='#0F172A')
    ax.text(50, 93, "Decoupled Presentation, Agent Pipeline, Local Neural Inference & Storage", fontsize=9, ha='center', color='#64748B')
    
    # Tier 1: Client
    t1 = FancyBboxPatch((5, 74), 90, 16, boxstyle="round,pad=1", ec="#0284C7", fc="#F0F9FF", lw=1.5)
    ax.add_patch(t1)
    ax.text(7, 87, "TIER 1: PRESENTATION & WORKSPACE (React 19 + Vite + Three.js)", fontsize=9.5, fontweight='bold', color="#0369A1")
    
    boxes_t1 = [
        ("3D Neural Orb\n(GLSL WebGL)", 7, 76, 20, 9),
        ("Chat Feed & Trace\n(Markdown + Chunks)", 29, 76, 20, 9),
        ("3D DNA Explorer\n(Session Splines)", 51, 76, 20, 9),
        ("Developer Studio\n(Workbench + Telemetry)", 73, 76, 20, 9)
    ]
    for label, x, y, w, h in boxes_t1:
        b = FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.5", ec="#38BDF8", fc="#FFFFFF", lw=1)
        ax.add_patch(b)
        ax.text(x + w/2, y + h/2, label, fontsize=8, ha='center', va='center', color="#0F172A", fontweight='bold')

    # Arrow 1 to 2
    ax.annotate("", xy=(50, 67), xytext=(50, 74), arrowprops=dict(arrowstyle="<->", color="#0284C7", lw=1.5))
    ax.text(52, 70.5, "Native WebSocket Protocol (Port 4200: JSON Envelopes & SSE)", fontsize=8, color="#0284C7", fontweight='bold')

    # Tier 2: Pipeline Core
    t2 = FancyBboxPatch((5, 38), 90, 28, boxstyle="round,pad=1", ec="#4F46E5", fc="#EEF2FF", lw=1.5)
    ax.add_patch(t2)
    ax.text(7, 63, "TIER 2: 6-STAGE AUTONOMOUS AGENT PIPELINE (Node.js Serverless Engine)", fontsize=9.5, fontweight='bold', color="#4338CA")
    
    p_stages = [
        ("Stage 1\nInputParser", 7, 48, 13, 12, "#E0E7FF", "#4338CA"),
        ("Stage 2\nContextMgr", 22, 48, 13, 12, "#E0E7FF", "#4338CA"),
        ("Stage 3\nRouterLayer", 37, 48, 13, 12, "#FEF3C7", "#D97706"),
        ("Stage 4\nExecutionLayer", 52, 48, 16, 12, "#DCFCE7", "#15803D"),
        ("Stage 5\nReflection", 70, 48, 11, 12, "#FCE7F3", "#BE185D"),
        ("Stage 6\nOutputLayer", 83, 48, 11, 12, "#E0E7FF", "#4338CA")
    ]
    for label, x, y, w, h, bg, tc in p_stages:
        b = FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.5", ec=tc, fc=bg, lw=1)
        ax.add_patch(b)
        ax.text(x + w/2, y + h/2, label, fontsize=7.5, ha='center', va='center', color=tc, fontweight='bold')
    
    # Connecting pipeline arrows
    for i in range(len(p_stages)-1):
        x1 = p_stages[i][1] + p_stages[i][3]
        x2 = p_stages[i+1][1]
        ax.annotate("", xy=(x2, 54), xytext=(x1, 54), arrowprops=dict(arrowstyle="->", color="#4F46E5", lw=1.2))

    # Subsystem support within Tier 2
    b_sub = FancyBboxPatch((7, 40), 86, 6, boxstyle="round,pad=0.3", ec="#818CF8", fc="#FFFFFF", lw=1)
    ax.add_patch(b_sub)
    ax.text(50, 43, "Central EventBus Hub  •  Task Queue Scheduler (drainQueue)  •  Plugin Manager (WebSearch, FLUX.2, Terminal)", fontsize=7.5, ha='center', va='center', color="#3730A3")

    # Arrow 2 to 3
    ax.annotate("", xy=(50, 31), xytext=(50, 38), arrowprops=dict(arrowstyle="->", color="#059669", lw=1.5))
    ax.text(52, 34.5, "Local Inference & Sandboxed Execution", fontsize=8, color="#059669", fontweight='bold')

    # Tier 3: Local Models & Workspace
    t3 = FancyBboxPatch((5, 5), 90, 25, boxstyle="round,pad=1", ec="#059669", fc="#F0FDF4", lw=1.5)
    ax.add_patch(t3)
    ax.text(7, 27, "TIER 3: LOCAL NEURAL ENGINES & PERSISTENT WORKSPACE", fontsize=9.5, fontweight='bold', color="#047857")
    
    boxes_t3 = [
        ("Ollama Local Daemon\n(localhost:11434)\nllama3.2 / llama3 / qwen", 7, 7, 26, 17, "#DCFCE7", "#166534"),
        ("Python 3.13 Runtime\npython-docx Compiler\ncompile_doc.py script", 36, 7, 26, 17, "#FEF3C7", "#92400E"),
        ("Workspace Filesystem\nuser_data.json / memory.json\nresolveSafePath Sandboxed Root", 65, 7, 28, 17, "#E0F2FE", "#075985")
    ]
    for label, x, y, w, h, bg, tc in boxes_t3:
        b = FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.5", ec=tc, fc=bg, lw=1)
        ax.add_patch(b)
        ax.text(x + w/2, y + h/2, label, fontsize=7.5, ha='center', va='center', color=tc, fontweight='bold')

    plt.tight_layout()
    out_p = os.path.join(OUT_DIR, "system_architecture.png")
    plt.savefig(out_p, dpi=300, bbox_inches='tight')
    plt.close()
    print("Generated:", out_p)

# ---------------------------------------------------------------------------
# 2. UML Use Case Diagram (Figure 5.2)
# ---------------------------------------------------------------------------
def create_use_case_diagram():
    fig, ax = plt.subplots(figsize=(10, 6.5), dpi=300)
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 100)
    ax.axis('off')
    
    # Title
    ax.text(50, 96, "Figure 5.2: UML Use Case Diagram — ARIA Platform", fontsize=13, fontweight='bold', ha='center', color='#0F172A')
    
    # Boundary
    boundary = FancyBboxPatch((25, 5), 58, 86, boxstyle="round,pad=0.5", ec="#334155", fc="#F8FAFC", lw=1.5, ls="--")
    ax.add_patch(boundary)
    ax.text(54, 88, "ARIA SYSTEM BOUNDARY", fontsize=10, fontweight='bold', color="#475569", ha='center')

    # Actor 1: End-User
    ax.text(12, 65, "[User]", fontsize=12, fontweight='bold', ha='center', color="#0284C7")
    ax.text(12, 58, "Conversational\nEnd-User", fontsize=9, fontweight='bold', ha='center', color="#0F172A")
    
    # Actor 2: Developer/Admin
    ax.text(92, 45, "[Admin]", fontsize=12, fontweight='bold', ha='center', color="#4F46E5")
    ax.text(92, 38, "System\nDeveloper / Admin", fontsize=9, fontweight='bold', ha='center', color="#0F172A")

    # Use cases
    use_cases = [
        ("UC01: Chat & Streaming Dialogue", 54, 80),
        ("UC02: Speech Interaction via 3D Orb", 54, 71),
        ("UC03: Autonomous Word Doc Synthesis", 54, 62),
        ("UC04: In-App Document Preview (.docx)", 54, 53),
        ("UC05: Multi-Modal Image Synthesis", 54, 44),
        ("UC06: Live Web Search & Asset Lookup", 54, 35),
        ("UC07: 3D DNA Historical Trace Navigation", 54, 26),
        ("UC08: Inspect Pipeline Telemetry & Logs", 54, 17),
        ("UC09: Manage Models in Model Hub", 54, 9),
    ]
    for text, cx, cy in use_cases:
        ellipse = FancyBboxPatch((cx-22, cy-3), 44, 6, boxstyle="round,pad=0.8", ec="#0284C7", fc="#FFFFFF", lw=1.2)
        ax.add_patch(ellipse)
        ax.text(cx, cy, text, fontsize=8, ha='center', va='center', color="#0F172A", fontweight='bold')

    # User associations (UC01 - UC07)
    for i in range(7):
        cy = use_cases[i][2]
        ax.plot([15, 32], [60, cy], color="#0284C7", lw=1)

    # Admin associations (UC03, UC07, UC08, UC09)
    admin_targets = [2, 6, 7, 8]
    for idx in admin_targets:
        cy = use_cases[idx][2]
        ax.plot([89, 76], [42, cy], color="#4F46E5", lw=1, ls=":")

    plt.tight_layout()
    out_p = os.path.join(OUT_DIR, "use_case_diagram.png")
    plt.savefig(out_p, dpi=300, bbox_inches='tight')
    plt.close()
    print("Generated:", out_p)

# ---------------------------------------------------------------------------
# 3. Context-Level DFD (Level 0) (Figure 5.3)
# ---------------------------------------------------------------------------
def create_dfd_level_0():
    fig, ax = plt.subplots(figsize=(10, 6.2), dpi=300)
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 100)
    ax.axis('off')
    
    ax.text(50, 96, "Figure 5.3: Context-Level Data Flow Diagram (DFD Level 0)", fontsize=13, fontweight='bold', ha='center', color='#0F172A')
    
    # Central Process: 0.0 ARIA Platform
    p0 = Circle((50, 50), 14, ec="#0284C7", fc="#E0F2FE", lw=2)
    ax.add_patch(p0)
    ax.text(50, 52, "0.0\nARIA WORKFLOW\nAI PLATFORM", fontsize=9, fontweight='bold', ha='center', va='center', color="#0369A1")

    # External Entities
    entities = [
        ("Conversational\nUser", 12, 50, 18, 12, "#F8FAFC", "#0F172A"),
        ("Local Ollama\nDaemon (11434)", 50, 86, 22, 10, "#F0FDF4", "#15803D"),
        ("Search Engines\n(DuckDuckGo/Yandex)", 88, 50, 20, 12, "#FFFBEB", "#B45309"),
        ("Workspace Files &\nData Stores (JSON)", 50, 14, 24, 10, "#F5F3FF", "#6D28D9")
    ]
    for label, cx, cy, w, h, bg, tc in entities:
        b = FancyBboxPatch((cx - w/2, cy - h/2), w, h, boxstyle="round,pad=0.3", ec=tc, fc=bg, lw=1.5)
        ax.add_patch(b)
        ax.text(cx, cy, label, fontsize=8, ha='center', va='center', color=tc, fontweight='bold')

    # Arrows & Data Flows
    # User <-> Process
    ax.annotate("", xy=(36, 52), xytext=(21, 52), arrowprops=dict(arrowstyle="->", color="#0284C7", lw=1.5))
    ax.text(28.5, 54, "Prompts, Voice, Commands", fontsize=7, ha='center', color="#0284C7", fontweight='bold')
    
    ax.annotate("", xy=(21, 48), xytext=(36, 48), arrowprops=dict(arrowstyle="->", color="#0284C7", lw=1.5))
    ax.text(28.5, 44.5, "Streaming Text, Docs, UI 3D", fontsize=7, ha='center', color="#0284C7")

    # Process <-> Ollama
    ax.annotate("", xy=(48, 81), xytext=(48, 64), arrowprops=dict(arrowstyle="->", color="#15803D", lw=1.5))
    ax.text(42, 72, "Prompt Envelopes", fontsize=7, ha='right', color="#15803D")
    
    ax.annotate("", xy=(52, 64), xytext=(52, 81), arrowprops=dict(arrowstyle="->", color="#15803D", lw=1.5))
    ax.text(58, 72, "Token Stream & Intent JSON", fontsize=7, ha='left', color="#15803D")

    # Process <-> Search
    ax.annotate("", xy=(78, 52), xytext=(64, 52), arrowprops=dict(arrowstyle="->", color="#B45309", lw=1.5))
    ax.text(71, 54, "Search Query", fontsize=7, ha='center', color="#B45309")
    
    ax.annotate("", xy=(64, 48), xytext=(78, 48), arrowprops=dict(arrowstyle="->", color="#B45309", lw=1.5))
    ax.text(71, 44.5, "Scraped Assets / Videos", fontsize=7, ha='center', color="#B45309")

    # Process <-> Filesystem
    ax.annotate("", xy=(48, 19), xytext=(48, 36), arrowprops=dict(arrowstyle="->", color="#6D28D9", lw=1.5))
    ax.text(42, 27, "Write Files / Facts", fontsize=7, ha='right', color="#6D28D9")
    
    ax.annotate("", xy=(52, 36), xytext=(52, 19), arrowprops=dict(arrowstyle="->", color="#6D28D9", lw=1.5))
    ax.text(58, 27, "Profile, Traces, Memory", fontsize=7, ha='left', color="#6D28D9")

    plt.tight_layout()
    out_p = os.path.join(OUT_DIR, "dfd_level_0.png")
    plt.savefig(out_p, dpi=300, bbox_inches='tight')
    plt.close()
    print("Generated:", out_p)

# ---------------------------------------------------------------------------
# 4. Level 1 DFD: The 6 Pipeline Stages (Figure 5.4)
# ---------------------------------------------------------------------------
def create_dfd_level_1():
    fig, ax = plt.subplots(figsize=(10, 6.5), dpi=300)
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 100)
    ax.axis('off')
    
    ax.text(50, 96, "Figure 5.4: Level 1 Data Flow Diagram (The 6 Pipeline Stages)", fontsize=13, fontweight='bold', ha='center', color='#0F172A')

    # 6 Processes
    procs = [
        ("1.0\nInputParser", 10, 72),
        ("2.0\nContextManager", 26, 72),
        ("3.0\nRouterLayer", 42, 72),
        ("4.0\nExecutionLayer", 58, 72),
        ("5.0\nReflectionLayer", 74, 72),
        ("6.0\nOutputLayer", 90, 72)
    ]
    for label, cx, cy in procs:
        c = Circle((cx, cy), 5.5, ec="#0284C7", fc="#E0F2FE", lw=1.5)
        ax.add_patch(c)
        ax.text(cx, cy, label, fontsize=7, fontweight='bold', ha='center', va='center', color="#0369A1")

    # Connect processes linearly
    for i in range(len(procs)-1):
        x1 = procs[i][1] + 5.5
        x2 = procs[i+1][1] - 5.5
        ax.annotate("", xy=(x2, 72), xytext=(x1, 72), arrowprops=dict(arrowstyle="->", color="#0284C7", lw=1.2))

    # Data Stores
    stores = [
        ("D1: user_data.json\n(Profile & Facts)", 26, 32, 18, 9),
        ("D2: memory.json\n(Turn History)", 42, 32, 18, 9),
        ("D3: execution_trace.json\n(Diagnostic Telemetry)", 62, 32, 20, 9),
        ("D4: Workspace Files\n(docx/ & images/)", 82, 32, 18, 9)
    ]
    for label, cx, cy, w, h in stores:
        b = Rectangle((cx - w/2, cy - h/2), w, h, ec="#4F46E5", fc="#EEF2FF", lw=1.2)
        ax.add_patch(b)
        ax.text(cx, cy, label, fontsize=7, fontweight='bold', ha='center', va='center', color="#4338CA")

    # Flow arrows to/from stores
    # 2.0 ContextManager <-> D1 and D2
    ax.annotate("", xy=(26, 66.5), xytext=(26, 36.5), arrowprops=dict(arrowstyle="<->", color="#059669", lw=1.2))
    ax.text(27, 51, "Read Profile / History", fontsize=6.5, color="#059669", rotation=90)
    
    # 5.0 ReflectionLayer -> D1 & D3
    ax.annotate("", xy=(35, 32), xytext=(74, 66.5), arrowprops=dict(arrowstyle="->", color="#D97706", lw=1.2))
    ax.text(53, 50, "Update Facts (D1)", fontsize=6.5, color="#D97706", rotation=-40)
    
    ax.annotate("", xy=(66, 36.5), xytext=(74, 66.5), arrowprops=dict(arrowstyle="->", color="#D97706", lw=1.2))
    ax.text(72, 51, "Append Trace (D3)", fontsize=6.5, color="#D97706", rotation=75)

    # 4.0 ExecutionLayer -> D4
    ax.annotate("", xy=(82, 36.5), xytext=(58, 66.5), arrowprops=dict(arrowstyle="->", color="#15803D", lw=1.2))
    ax.text(68, 56, "Compile .docx / PNG", fontsize=6.5, color="#15803D", rotation=-50)

    # External User In/Out
    ax.annotate("", xy=(4.5, 72), xytext=(0, 72), arrowprops=dict(arrowstyle="->", color="#0F172A", lw=1.5))
    ax.text(2, 75, "Raw Prompt", fontsize=7, ha='center', fontweight='bold')
    
    ax.annotate("", xy=(100, 72), xytext=(95.5, 72), arrowprops=dict(arrowstyle="->", color="#0F172A", lw=1.5))
    ax.text(98, 75, "Response / File", fontsize=7, ha='center', fontweight='bold')

    plt.tight_layout()
    out_p = os.path.join(OUT_DIR, "dfd_level_1.png")
    plt.savefig(out_p, dpi=300, bbox_inches='tight')
    plt.close()
    print("Generated:", out_p)

# ---------------------------------------------------------------------------
# 5. Level 2 DFD: Execution Layer Decomposition (Figure 5.5)
# ---------------------------------------------------------------------------
def create_dfd_level_2():
    fig, ax = plt.subplots(figsize=(10, 6.2), dpi=300)
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 100)
    ax.axis('off')
    
    ax.text(50, 96, "Figure 5.5: Level 2 DFD — Execution Layer (Process 4.0) Decomposition", fontsize=13, fontweight='bold', ha='center', color='#0F172A')

    # Sub-processes of 4.0
    subprocs = [
        ("4.1\nReactive Chat\nStreamer", 20, 70),
        ("4.2\nDocument\nPlanner", 50, 70),
        ("4.3\nSection\nGenerator", 80, 70),
        ("4.4\nPython Docx\nCompiler", 65, 35),
        ("4.5\nSandboxed Tool\nExecutor", 20, 35)
    ]
    for label, cx, cy in subprocs:
        c = Circle((cx, cy), 7, ec="#15803D", fc="#DCFCE7", lw=1.5)
        ax.add_patch(c)
        ax.text(cx, cy, label, fontsize=7, fontweight='bold', ha='center', va='center', color="#166534")

    # Connect 4.2 -> 4.3 -> 4.4
    ax.annotate("", xy=(73, 70), xytext=(57, 70), arrowprops=dict(arrowstyle="->", color="#15803D", lw=1.3))
    ax.text(65, 73, "Chapter Plan", fontsize=7, ha='center', color="#15803D")

    ax.annotate("", xy=(68, 42), xytext=(78, 63), arrowprops=dict(arrowstyle="->", color="#15803D", lw=1.3))
    ax.text(75, 52, "Markdown Prose", fontsize=7, ha='center', color="#15803D")

    # Input from Stage 3 Router
    ax.annotate("", xy=(13, 70), xytext=(3, 70), arrowprops=dict(arrowstyle="->", color="#0F172A", lw=1.5))
    ax.text(8, 73, "Routed Intent", fontsize=7, ha='center', fontweight='bold')

    ax.annotate("", xy=(43, 70), xytext=(3, 70), arrowprops=dict(arrowstyle="->", color="#0F172A", lw=1.5, ls="--"))
    ax.annotate("", xy=(13, 35), xytext=(3, 70), arrowprops=dict(arrowstyle="->", color="#0F172A", lw=1.5, ls="--"))

    # Output to Stage 5
    ax.annotate("", xy=(97, 35), xytext=(72, 35), arrowprops=dict(arrowstyle="->", color="#0F172A", lw=1.5))
    ax.text(85, 38, "Generated Word .docx", fontsize=7, ha='center', fontweight='bold')

    # Workspace write
    ws_box = Rectangle((40, 10), 20, 8, ec="#64748B", fc="#F1F5F9", lw=1)
    ax.add_patch(ws_box)
    ax.text(50, 14, "Workspace Dir\n(AriaWorkspace)", fontsize=7, fontweight='bold', ha='center', va='center')
    
    ax.annotate("", xy=(50, 18), xytext=(63, 28), arrowprops=dict(arrowstyle="->", color="#64748B", lw=1.2))

    plt.tight_layout()
    out_p = os.path.join(OUT_DIR, "dfd_level_2.png")
    plt.savefig(out_p, dpi=300, bbox_inches='tight')
    plt.close()
    print("Generated:", out_p)

# ---------------------------------------------------------------------------
# 6. Sequence Diagram (Figure 5.6)
# ---------------------------------------------------------------------------
def create_sequence_diagram():
    fig, ax = plt.subplots(figsize=(10, 6.5), dpi=300)
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 100)
    ax.axis('off')
    
    ax.text(50, 96, "Figure 5.6: Interaction Sequence Diagram — Multi-Turn Execution & Reflection", fontsize=13, fontweight='bold', ha='center', color='#0F172A')

    # Lifelines
    lifelines = [
        ("Browser UI\n(React 19)", 10),
        ("WebSocket\n(Port 4200)", 30),
        ("Pipeline Core\n(Node.js)", 50),
        ("Ollama Daemon\n(Local LLM)", 70),
        ("Workspace\nFilesystem", 90)
    ]
    for name, x in lifelines:
        b = FancyBboxPatch((x-8, 86), 16, 7, boxstyle="round,pad=0.2", ec="#334155", fc="#F8FAFC", lw=1.2)
        ax.add_patch(b)
        ax.text(x, 89.5, name, fontsize=7.5, fontweight='bold', ha='center', va='center', color="#0F172A")
        ax.plot([x, x], [86, 8], color="#CBD5E1", lw=1.2, ls="--")

    # Sequence steps (y coordinates descending)
    steps = [
        (80, 10, 30, "1. sendPrompt(text)", "#0284C7"),
        (74, 30, 50, "2. enqueuePrompt() & init Context", "#4F46E5"),
        (68, 50, 70, "3. Classify Intent (RouterLayer)", "#D97706"),
        (62, 70, 50, "4. Return Decision: {mode: 'document'}", "#D97706"),
        (56, 50, 70, "5. Iterative Section Generation", "#15803D"),
        (50, 70, 50, "6. Section Markdown Streams", "#15803D"),
        (44, 50, 90, "7. compile_doc.py (python-docx)", "#6D28D9"),
        (38, 90, 50, "8. Saved docx/ai_report.docx", "#6D28D9"),
        (32, 50, 70, "9. Reflection: Extract User Facts", "#BE185D"),
        (26, 50, 90, "10. Atomic Write user_data.json", "#BE185D"),
        (20, 50, 30, "11. emit('chat:complete', {file})", "#0284C7"),
        (14, 30, 10, "12. Render File Card & Preview Modal", "#0284C7")
    ]
    for y, x1, x2, label, col in steps:
        ax.annotate("", xy=(x2, y), xytext=(x1, y), arrowprops=dict(arrowstyle="->", color=col, lw=1.3))
        mid = (x1 + x2) / 2
        ax.text(mid, y + 1.5, label, fontsize=6.8, ha='center', color=col, fontweight='bold')

    plt.tight_layout()
    out_p = os.path.join(OUT_DIR, "sequence_diagram.png")
    plt.savefig(out_p, dpi=300, bbox_inches='tight')
    plt.close()
    print("Generated:", out_p)

# ---------------------------------------------------------------------------
# 7. State Transition Diagram (Figure 5.7)
# ---------------------------------------------------------------------------
def create_state_diagram():
    fig, ax = plt.subplots(figsize=(10, 5.8), dpi=300)
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 100)
    ax.axis('off')
    
    ax.text(50, 95, "Figure 5.7: Agent Finite State Machine (FSM) State Transition Diagram", fontsize=13, fontweight='bold', ha='center', color='#0F172A')

    states = [
        ("IDLE", 10, 50, "#F1F5F9", "#475569"),
        ("INPUT_PARSING", 30, 80, "#E0E7FF", "#4338CA"),
        ("CONTEXT_BUILD", 55, 80, "#E0F2FE", "#0369A1"),
        ("ROUTING", 85, 80, "#FEF3C7", "#D97706"),
        ("EXECUTING\n(Stream/Doc/Tool)", 85, 30, "#DCFCE7", "#15803D"),
        ("REFLECTING\n(Fact Extraction)", 55, 20, "#FCE7F3", "#BE185D"),
        ("OUTPUT_DISPATCH", 25, 20, "#E0E7FF", "#4338CA")
    ]
    for name, cx, cy, bg, tc in states:
        b = FancyBboxPatch((cx-9, cy-6), 18, 12, boxstyle="round,pad=0.5", ec=tc, fc=bg, lw=1.5)
        ax.add_patch(b)
        ax.text(cx, cy, name, fontsize=7.5, fontweight='bold', ha='center', va='center', color=tc)

    # Transitions
    transitions = [
        ((19, 53), (23, 76), "User Prompt Ingest"),
        ((39, 80), (46, 80), "Normal Query"),
        ((64, 80), (76, 80), "Enriched Snapshot"),
        ((85, 74), (85, 36), "Intent Classified"),
        ((76, 27), (64, 23), "Execution Finished"),
        ((46, 20), (34, 20), "Facts Synced"),
        ((20, 26), (12, 44), "WebSocket Complete")
    ]
    for (x1, y1), (x2, y2), label in transitions:
        ax.annotate("", xy=(x2, y2), xytext=(x1, y1), arrowprops=dict(arrowstyle="->", color="#0F172A", lw=1.2))
        mx = (x1 + x2)/2
        my = (y1 + y2)/2
        ax.text(mx, my + 2, label, fontsize=6.8, ha='center', color="#334155", fontweight='bold')

    plt.tight_layout()
    out_p = os.path.join(OUT_DIR, "state_diagram.png")
    plt.savefig(out_p, dpi=300, bbox_inches='tight')
    plt.close()
    print("Generated:", out_p)

def main():
    print("Rendering publication-quality architectural diagrams...")
    create_system_architecture()
    create_use_case_diagram()
    create_dfd_level_0()
    create_dfd_level_1()
    create_dfd_level_2()
    create_sequence_diagram()
    create_state_diagram()
    print("All 7 diagrams generated successfully in:", OUT_DIR)

if __name__ == "__main__":
    main()
