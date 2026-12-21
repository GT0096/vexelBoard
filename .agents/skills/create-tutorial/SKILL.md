---
name: create-tutorial
description: >-
  Convert any lecture transcript (YouTube URL/transcript, copy-pasted text,
  .txt/.md/.pdf/.srt/.vtt file, or indexed Knowledge Studio source) into a
  beautiful, visual storytelling explanation board on Vexelboard. Works across
  science, engineering, mathematics, computer science, medicine, pharmacology,
  law, audit, tax, commerce, accounting, business, finance, trading, and every
  other field.
---

# Create Visual Tutorial Board (`/create-tutorial`)

Turn any raw lecture transcript, notes, article, or document into a structured, magazine-quality **4-Act visual storytelling whiteboard** on Vexelboard—complete with tailored diagrams, interactive HTML widgets/simulations/infographics, equations, charts, worked cases, and runnable code.

## Important Rules

- Prefer native `vexelboard_*` MCP tools (`http://127.0.0.1:45789/mcp`) when connected.
- Otherwise run `vexel.mjs` / `vexel-knowledge.mjs` from the sibling companion skills (`vexelboard-canvas`, `vexelboard-knowledge`) with loopback HTTP access allowed.
- **Never read or edit Vexelboard's `src/**` files.** Call `vexelboard_help` for payload schemas.
- Always pass deterministic `id`, `x`, `y`, `w`, and `h` values so your storyboard reads cleanly left-to-right and top-to-bottom with zero overlaps.

## Workflow

### Step 1: Ingest & Distill the Source
Accept **any** format:
- **YouTube URL / transcript**: Extract transcript/key timestamps via Knowledge Studio (`vexelboard_search_knowledge`) or user-provided transcript text.
- **Copy-pasted text / `.txt` / `.md` / `.srt` / `.vtt` / `.pdf`**: Strip timestamp clutter and filler words while preserving every core definition, causal chain, formula, numeric example, statute/case citation, and edge case.
- **Existing Vexelboard board**: Call `vexelboard_inspect_board` first so you place the new tutorial in empty space (`boardBounds.x + boardBounds.w + 180` if content already exists, or `x: 0, y: 0` on an empty board).

Distill into:
1. **The Core Story / Hook** (why this matters in one crisp sentence).
2. **3–6 Mechanism Chapters** in strict causal order (building intuition → formal mechanism → edge cases).
3. **Key Artifacts**: formulas, data curves, decision trees, timelines, legal tests, T-accounts, payoff diagrams, algorithms, or anatomical/molecular processes.
4. **A Worked Real-World Example** with concrete numbers or facts.
5. **Summary & Common Traps / Exam Pitfalls**.

### Step 2: Select Domain Visual Grammar
Read [references/domain-blueprints.md](./references/domain-blueprints.md) and pick the visual grammar matching the lecture's field (covering Science, Engineering, Math, CS/AI, Medicine, Pharma, Law, Audit, Tax, Commerce/Accounting, Business Strategy, Finance & Quantitative Trading, and Humanities/Economics).

Combine visual types purposefully—**never build a wall of text sticky notes**:
- **Interactive HTML Widgets / Infographics / 3D Simulations** (`vexelboard_create_html_card` / `add-html`): best for interactive sliders/knobs, dynamic 3D mechanisms, editorial infographics, T-accounts, payoff curves, clinical pathways, or multi-tab comparisons.
- **Connected Diagrams** (`vexelboard_create_diagram` / `add-diagram`): flowcharts, architectures, legal IRAC/test trees, audit control workflows, biological signaling cascades, ERDs.
- **Spatial Vector Scenes** (`vexelboard_create_vector_scene` / `add-scene`): crisp annotated geometry, memory arrays/stacks, molecular/orbital sketches, structural cross-sections.
- **2D / 3D Data & Math Graphs** (`vexelboard_create_graph` / `add-graph`): functions, statistical distributions, OHLC candlesticks, heatmaps, `surface3d`, `scatter3d`.
- **KaTeX Equations** (`vexelboard_add_equation` / `add-equation`): exact governing laws, theorems, accounting identities, DCF/Black-Scholes/pharmacokinetics formulas.
- **Runnable Code Pipelines** (`vexelboard_add_code_card` + `vexelboard_connect_elements`): CS/ML/Stats/Quant lectures where executable Python/JS clarifies the math.

### Step 3: Build the 4-Act Spatial Storyboard
Use a clean deterministic grid with generous breathing room (`gap >= 40px`):

- **Act I — Hero Banner & Narrative Roadmap** (`y = 0`):
  - Full-width header note (`x = 0, y = 0, w = totalW, h = 190`) with title, compelling opening hook, field badge, learning objectives, and a numbered roadmap (`1 → 2 → 3 → ...`).
  - Optional hero infographic/timeline HTML card (`vexelboard_create_html_card`, `kind: "infographic"`) if the lecture spans a rich history or multi-layer system.

- **Act II — Illustrated Mechanism Chapters** (`y = 230`, columns spaced `colStride = 640px`, each column `w = 580px`):
  For each chapter `i = 0..N-1` at `colX = i * 640`:
  1. **Storytelling Note** (`y = 230, h = 210–280`): intuition, plain-language analogy, core principle, and 3–4 tight bullet takeaways.
  2. **Equation Card** (when relevant, `y = noteBottom + 24, h = 100`).
  3. **Primary Visual** (`y = prevBottom + 24, w = 580, h = 380–440`): tailored HTML simulation/infographic, `SpatialScene`, ReactFlow diagram, 2D/3D Graph, or 3D Scene.
  4. **Connect chapters** (`vexelboard_connect_elements`) when flow/causality links Chapter `i` → Chapter `i+1`.

- **Act III — Worked Real-World Case / Live Lab** (`y = act2Bottom + 60`):
  - Left (`w = 600`): Step-by-step concrete worked case (numbers, patient case, court ruling, tax computation, journal entries, or trade setup).
  - Right (`w = 680`): Interactive calculator/simulator HTML card, runnable Python code pipeline → live Graph Card, or annotated ledger/decision matrix.

- **Act IV — Synthesis, Comparison & Common Traps** (`y = act3Bottom + 60`):
  - Executive takeaway note + "Common Mistakes / Exam Traps" checklist (`w = 600`).
  - Clean recap visual / cheat-sheet HTML infographic (`w = 680`).

### Step 4: Visual QA & Polish
1. Call `vexelboard_capture_board` (`mode: "board"`).
2. Visually inspect the captured PNG for clipped titles, overlapping cards, uneven spacing, or readability issues.
3. Adjust any misalignments using `vexelboard_move_elements` (or resize/update individual cards in place via `cardId`).
4. Summarize the completed board structure for the user, including interactive controls they can try.
