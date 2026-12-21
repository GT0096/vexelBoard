---
name: vexelboard-canvas
description: >-
  Inspect the live Vexelboard whiteboard, capture hand-drawn canvas selections
  as PNGs, and draw or replace visual elements on the canvas (Markdown sticky
  notes, connected ReactFlow diagrams, custom SpatialScene vector illustrations,
  KaTeX LaTeX equations, interactive 2D/3D Plotly/GeoGebra Graph Cards, 3D Scenes,
  and runnable Code Pipelines). Use whenever working in Antigravity (Gemini),
  Claude (Claude Desktop / Claude Code), or OpenAI (ChatGPT / Codex Desktop)
  alongside Vexelboard to vectorize/refine selected sketches, plot
  data/equations/OHLC/3D, wire multi-stage code pipelines, or push visual cards
  onto the user's active board.
---

# Vexelboard Canvas Companion Skill

Use Vexelboard as your visual spatial whiteboard while researching, coding, or designing in Antigravity (Gemini), Claude (Claude Desktop / Claude Code), or OpenAI (ChatGPT / Codex Desktop).

## Important Execution Rules

- **Prefer native `vexelboard_*` MCP tools** when connected (`http://127.0.0.1:45789/mcp`).
- **When running [scripts/vexel.mjs](./scripts/vexel.mjs) via shell (`run_command` / terminal), run it with loopback HTTP access allowed** (e.g., `BypassSandbox: true` in Antigravity), because restrictive sandboxes block loopback HTTP (`127.0.0.1:45789`) and reads of `~/.vexelboard-bridge.json`.
- In the commands below, `<skill-dir>` refers to the folder containing this `SKILL.md` (whether installed globally in `~/.gemini/config/skills/vexelboard-canvas`, `~/.claude/skills/vexelboard-canvas`, `~/.codex/skills/vexelboard-canvas`, `~/.agents/skills/vexelboard-canvas`, or locally in `.agents/skills/vexelboard-canvas`).
- **Never read, grep, or edit Vexelboard's `src/**` source code** to place or update whiteboard content — call `vexelboard_help` or `node "<skill-dir>/scripts/vexel.mjs" help [topic]` (`graph | diagram | scene | 3d | code | pipeline | connect | all`) for payload schemas.
- If `status` fails with `ECONNREFUSED` even with loopback access allowed, ask the user to open Vexelboard instead of inspecting `src/**`.

## Quick Workflow

Run the bundled helper script [scripts/vexel.mjs](./scripts/vexel.mjs) with Node. It automatically discovers the running Vexelboard instance from `~/.vexelboard-bridge.json` (default `http://127.0.0.1:45789`).

1. **Check connection, inspect full board state & visually verify**:
   ```bash
   node "<skill-dir>/scripts/vexel.mjs" status
   node "<skill-dir>/scripts/vexel.mjs" board
   node "<skill-dir>/scripts/vexel.mjs" capture-board
   node "<skill-dir>/scripts/vexel.mjs" capture-viewport
   ```
   - `board` (`vexelboard_inspect_board`) returns all notes, ReactFlow/native diagrams, `SpatialScene` `vectorGroups` (`id`, `title`, `{x,y,w,h}`, `memberIds`), code cards, graphs, 3D scenes, equations, connectors, standalone shapes, and `boardBounds`.
   - `capture-board` (`vexelboard_capture_board`) auto-fits the whole board (or `--mode region --x ... --y ... --w ... --h ...`), captures a PNG to `filePath`, and restores the user's camera; inspect `filePath` with your image/file reader to visually check alignment and overlaps.

2. **Place structured notes, math, runnable code pipelines, move elements, or connect cards**:
   ```bash
   node "<skill-dir>/scripts/vexel.mjs" add-note --id note-1 --x 100 --y 100 --title "API Flow" --content "- Auth verifies JWT\n- Rate limiter runs before router"
   node "<skill-dir>/scripts/vexel.mjs" add-equation --id eq-1 --x 100 --y 360 --title "Attention" --latex "\\text{Attention}(Q,K,V)=\\text{softmax}\\left(\\frac{QK^T}{\\sqrt{d_k}}\\right)V"
   node "<skill-dir>/scripts/vexel.mjs" add-code --id code-1 --x 520 --y 100 --title "stage1.py" --language python --code "x = [1, 2, 3, 4, 5]\ny = [10, 24, 18, 32, 28]"
   node "<skill-dir>/scripts/vexel.mjs" move-elements --id note-1 --x 140 --y 120
   node "<skill-dir>/scripts/vexel.mjs" add-pipeline --json '{"stages":[{"title":"1_raw.py","code":"x = [1,2,3,4,5]\ny = [10,20,15,30,25]"},{"title":"2_process.py","code":"def transform(data):\n    return {\"title\":\"Scaled x2\",\"x\":data[\"x\"],\"y\":[v*2 for v in data[\"y\"]]}"},{"title":"3_summary.py","code":"def finish(data):\n    return {\"type\":\"bar\",\"title\":\"Processed Bars\",\"x\":data[\"x\"],\"y\":data[\"y\"]}"}],"graph":{"chartType":"bar","title":"Pipeline Bar Output"}}'
   ```
   - **Deterministic vs. auto layout**: Pass `--x`/`--y` (and `--id`/`--w`/`--h`) on any creation command (`add-note`, `add-equation`, `add-code`, `add-diagram`, `add-scene`, `add-graph`, `add-3d`) to place sequential tutorials in exact order; omit `x`/`y` to let Vexelboard auto-place in empty space.
   - **Repositioning & group cleanup**: `move-elements` (`vexelboard_move_elements`) moves or resizes any card or an entire `SpatialScene`/diagram `vectorGroup` by its group ID and re-routes bound connectors. `delete-elements` (`vexelboard_delete_elements`) accepts individual IDs or `vectorGroup` IDs.
   - **Zero-boilerplate Python pipelines:** Upstream connected cards automatically pass their returned/assigned dictionary into downstream cards via `def transform(data):`, `INPUT` / `DATA` / `PREV`, or top-level variables (as well as normalized `sys.stdin` for manual `json.loads(...)` and cross-language pipelines across all 16 supported runtimes).
   - **Auto-output capture:** Python cards automatically emit JSON for returned dicts, assigned plot dicts, trailing expressions, or top-level plot arrays (`x`, `y`, `z`, `open/high/low/close`, `series`, `expr`).
   - Connect any cards manually with `connect --from <id1> --to <id2> --from-port right --to-port left`. Running any card in a connected flow updates downstream Code Cards, unified Graph Cards (`graph-...`), and 3D Scenes (`s3d-...`).

3. **Create interactive 2D & 3D Plotly / GeoGebra Graph Cards (`add-graph` / `vexelboard_create_graph`)**:
   Vexelboard renders unified movable, resizable `GraphNode` cards supporting **16 chart types** (`function`, `line`, `smooth`, `area`, `bar`, `histogram`, `scatter`, `pie`, `violin`, `box`, `candlestick`, `heatmap`, `surface3d`, `scatter3d`, `line3d`, `bar3d`) plus customizable series/axis/grid/background/legend styling:
   ```bash
   node "<skill-dir>/scripts/vexel.mjs" add-graph --type candlestick --title "NVDA OHLC" --json '{"x":["Mon","Tue","Wed","Thu","Fri"],"open":[118,123,121,128,133],"high":[124,127,129,134,136],"low":[116,120,119,126,129],"close":[123,121,128,133,130]}'
   node "<skill-dir>/scripts/vexel.mjs" add-graph --type scatter3d --title "3D Helix" --json '{"x":[1,0,-1,0,1],"y":[0,1,0,-1,0],"z":[0,1,2,3,4],"color":"#8B5CF6"}'
   node "<skill-dir>/scripts/vexel.mjs" add-graph --id graph-1 --connect-from code-1 --type line --title "Linked Plot" --json '{"expr":"x^2 - 3*x","axisColor":"#0F172A","legendPosition":"right"}'
   ```

4. **Vectorize or refine a selected hand-drawn sketch on Vexelboard**:
   When the user asks to vectorize, clean up, or redraw their current Vexelboard selection:
   ```bash
   node "<skill-dir>/scripts/vexel.mjs" capture-selection
   ```
   - Inspect the returned `filePath` image directly with your image/file reader to see the exact hand-drawn shapes, labels, colors, and layout.
   - Then push a clean diagram (`add-diagram`) or custom 2D vector illustration (`add-scene`) placed at `selectionBounds` while replacing the raw selected stroke IDs:
   ```bash
   node "<skill-dir>/scripts/vexel.mjs" add-scene --json @scene.json --x 120 --y 140 --width 540 --height 420 --replace-ids stroke-1,stroke-2
   ```

5. **Build connected interactive diagrams or vector illustrations**:
   Pass JSON matching Vexelboard's schema (see [references/spatial-scene-spec.md](./references/spatial-scene-spec.md)):
   ```bash
   node "<skill-dir>/scripts/vexel.mjs" add-diagram --json '{"title":"Auth Flow","diagramType":"flowchart","direction":"LR","animated":true,"nodes":[{"id":"a","label":"Client"},{"id":"b","label":"Gateway"}],"edges":[{"source":"a","target":"b","label":"JWT"}]}'
   node "<skill-dir>/scripts/vexel.mjs" add-scene --json @scene.json
   ```

6. **Render canvas-immersed 3D objects, cars & experimental setups (`add-3d` / `vexelboard_create_3d_scene`)**:
   Vexelboard renders interactive orbitable & pannable 3D assemblies immersed directly onto the canvas (and inside Markdown notes via ```` ```3d ```` blocks). Built-in presets (`car`, `optics_bench`, `mechanics_rig`, `chemistry_setup`, `electromagnetism`, `surface_wave`) can be used directly or extended/composed from 3D primitives (`box`, `sphere`, `cylinder`, `cone`, `torus`, `wheel`, `spring`, `lens`, `prism`, `flask`, `plane`, `arrow3d`, `curve3d`, `surface3d` with `expr: "sin(x)*cos(y)"` / `xRange` / `zRange`, `mesh`, `label3d`):
   ```bash
   node "<skill-dir>/scripts/vexel.mjs" add-3d --preset car
   node "<skill-dir>/scripts/vexel.mjs" add-3d --json '{"title":"Custom Optical Rig","preset":"optics_bench","elements":[{"id":"extra-ray","type":"arrow3d","from":[0,0.4,0],"to":[2.5,0.8,0.2],"color":"#F59E0B","anim":{"pulseFlow":true}}]}'
   ```
   You can wire any Code Card to another Code Card, unified Graph Card, or 3D Scene using `connect --from <id1> --to <id2>` (or `vexelboard_connect_elements` via MCP).

7. **Render arbitrary interactive HTML widgets, 3D diagrams with custom knobs, or infographics (`add-html` / `vexelboard_create_html_card`)**:
   Vexelboard renders self-contained HTML/CSS/JS/SVG/Canvas2D/WebGL inside a sandboxed `<iframe>` (`sandbox="allow-scripts"`) directly on the canvas with code editor, interact/scroll-lock toggle, reload, resize, and connectors:
   ```bash
   node "<skill-dir>/scripts/vexel.mjs" add-html --title "Interactive Infographic" --kind infographic --file ./widget.html --width 760 --height 540
   ```
   Pass `--card-id <id>` (or `cardId` via MCP) to update an existing HTML widget in place.

## MCP Option

Vexelboard also exposes a native Streamable HTTP MCP endpoint while running (check `mcpUrl` in `status`, e.g. `http://127.0.0.1:45789/mcp`) usable by Antigravity (Gemini), Claude, and OpenAI (ChatGPT / Codex) with `vexelboard_status`, `vexelboard_inspect_board`, `vexelboard_capture_selection`, `vexelboard_capture_board`, `vexelboard_move_elements`, `vexelboard_delete_elements`, `vexelboard_add_note`, `vexelboard_create_diagram`, `vexelboard_create_vector_scene`, `vexelboard_create_graph`, `vexelboard_create_3d_scene`, `vexelboard_create_html_card`, `vexelboard_add_equation`, `vexelboard_add_code_card`, `vexelboard_connect_elements`, and `vexelboard_search_knowledge`.

## Validation

- Every command prints `{ "ok": true, ... }` JSON on success and exits non-zero on error.
- Pass explicit `x`/`y` (and `id`) whenever building an ordered multi-step tutorial or grid; omit `x`/`y` when you want Vexelboard to auto-place a card in empty space.
