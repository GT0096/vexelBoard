---
name: create-3d-diagram
description: >-
  Generate self-contained interactive HTML/CSS/JS widgets rendered directly on
  the Vexelboard canvas via `vexelboard_create_html_card` (or `add-html`). Use
  for interactive 3D diagrams with custom knobs/sliders, physics/math/engineering
  simulations, rich editorial infographics, dashboards, and visual explainers.
---

# Create Interactive 3D Diagrams & Infographics (`/create-3d-diagram`)

Build rich, interactive **HTML/CSS/JS/SVG/Canvas2D/WebGL** visualizations and render them directly inside Vexelboard using `vexelboard_create_html_card` (or `node "<vexelboard-canvas-dir>/scripts/vexel.mjs" add-html --file ...`).

## Core Rules

1. **Zero external CDN dependencies by default** — write 100% self-contained HTML + CSS + inline JS using Canvas 2D (3D projection/shading), WebGL, or SVG so widgets render instantaneously offline without CDN latency or failures. (Only load a CDN library like Three.js/D3 from `jsdelivr`/`cdnjs`/`unpkg` if the user explicitly asks for it.)
2. **Always include interactive controls when building 3D diagrams or simulations**:
   - Pointer-drag orbit (**yaw / pitch** rotation), wheel zoom, and a **Reset View** button.
   - **Play / Pause** animation toggle when motion helps understanding.
   - **Domain-specific custom knobs / sliders / toggles / presets** that genuinely recompute the 3D geometry, physics, or formula in real time (with live numeric readouts!).
3. **Responsive viewport sizing**:
   - Use `html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; }` for 3D viewports (or `overflow-y: auto` for long infographics).
   - Size `<canvas>` using `ResizeObserver` + `window.devicePixelRatio` so rendering stays razor-sharp when the user resizes the card on Vexelboard.
4. **Crisp visual craft**:
   - High-contrast color palette, subtle surface lighting/depth sorting (painter's algorithm or z-buffer for Canvas 2D 3D meshes), labeled axes/vectors/parts, clean rounded control drawer, and legible typography.
   - Never overlap labels or crowd controls over the main diagram.
5. **Default card sizing**:
   - Interactive 3D diagrams & simulations: `kind: "3d"`, `width: 720`, `height: 520`.
   - Editorial infographics & comparative visual explainers: `kind: "infographic"`, `width: 780`, `height: 560`.
   - Interactive calculators / dashboards: `kind: "dashboard"`, `width: 680`, `height: 480`.

## Workflow

1. **Design** the geometry/data model and choose the 3–5 most instructive custom knobs (e.g., for a 3D wave: Frequency, Amplitude, Damping, Phase; for a 3D atom/orbital: Quantum Numbers `n, l, m`; for an airfoil/engine: Angle of Attack, Flow Speed; for an options surface: Spot, Volatility, Expiry).
2. **Write** a single complete `<!doctype html>` document with clean inline `<style>` and `<script>`.
3. **Render** onto Vexelboard:
   - Via MCP: call `vexelboard_create_html_card` with `{ id?, cardId?, title, kind, html, x?, y?, width, height }`.
   - Via CLI: write to a temporary `.html` file and run `node "<skill-dir>/scripts/vexel.mjs" add-html --title "..." --kind 3d --file widget.html --width 720 --height 520` (with loopback HTTP access allowed).
   - To refine an existing widget in place, pass `cardId` (MCP) or `--card-id` (CLI).
4. **Verify**:
   - Call `vexelboard_capture_board` (or `capture-viewport`) and inspect the rendered PNG to confirm layout, lighting, labels, and controls look clean and unclipped.
   - Mention the interactive knobs/orbit controls the user can click inside the card.

## Minimal 3D Canvas Pattern (Zero-Dependency Blueprint)

When building a Canvas 2D 3D scene:
- Maintain camera `{ yaw, pitch, zoom }` updated on `pointerdown` / `pointermove` / `wheel`.
- Project 3D `(x, y, z)` → 2D `(sx, sy, depth)` with yaw around Y, pitch around X, and perspective `scale = fov / (fov + z)`.
- Depth-sort faces/spheres/segments back-to-front (`depth` descending) before drawing.
- Shade surfaces using dot product of face normal with a directional light vector.
- Re-render smoothly via `requestAnimationFrame` only while animating or dragging (conserve CPU/GPU when idle!).
