# Vexelboard Visual Schemas Reference

## 1. Interactive Connected Diagram (`add_reactflow_diagram`)
Use for flowcharts, system architectures, ERDs, state machines, mindmaps, and sequence topologies:

```json
{
  "title": "Service Architecture",
  "diagramType": "architecture",
  "direction": "LR",
  "animated": true,
  "nodes": [
    { "id": "client", "label": "Web App", "kind": "actor", "subtitle": "React 19" },
    { "id": "api", "label": "API Gateway", "kind": "service", "subtitle": "REST + MCP" },
    { "id": "db", "label": "SQLite + Vec", "kind": "database", "subtitle": "FTS5 + embeddings" }
  ],
  "edges": [
    { "id": "e1", "source": "client", "target": "api", "label": "HTTPS", "animated": true },
    { "id": "e2", "source": "api", "target": "db", "label": "Query" }
  ]
}
```

## 2. Custom First-Principles `SpatialScene` (`add_spatial_scene`)
Coordinates live inside a `0..1000` local box:

- `shape`: `kind` (`"circle"`, `"rect"`, `"diamond"`, `"hexagon"`, `"triangle"`, `"cylinder"`, ...), `x, y, w, h` OR `cx, cy, r`, optional `fill`, `stroke`, `fillOpacity`, `strokeStyle` (`"solid" | "dashed"`), `label`.
- `svg_path`: arbitrary SVG path `d` (`M ... C ... Q ... Z`), `stroke`, `fill`, `strokeWidth`.
- `connector`: `points: [[x1, y1], [x2, y2], ...]`, optional `curved: true`, `arrowEnd: true`, `animated: true`, `pulseColor`, `label`.
- `cell_strip`: `x, y, w, h, cells: ["..."], cellGap, connectorArrows`.
- `text`: `x, y, text, fontSize, bold, align`.

## 3. Unified Plotly / GeoGebra 2D & 3D Graph Card (`add_graph_card` / `vexelboard_create_graph`)

Supported `chartType` values (16 total):
- **2D Continuous & Data:** `function`, `line`, `smooth`, `area`, `bar`, `scatter`, `candlestick`
- **2D Statistical & Matrix:** `histogram`, `pie`, `violin`, `box`, `heatmap`
- **3D Interactive:** `surface3d`, `scatter3d`, `line3d`, `bar3d`

Configurable `data` hashmap shapes:
- Symbolic 2D function: `{ "expr": "sin(x) + 0.3*x", "xMin": -6, "xMax": 6 }` or `{ "functions": [{"expr": "sin(x)", "color": "#2563EB"}] }`
- Numeric `{ x, y }` or multi-series: `{ "x": [1,2,3], "y": [4,5,6] }` or `{ "x": [1,2,3], "series": [{"label": "A", "y": [...], "color": "#2563EB"}] }`
- 1D distribution (`bar`, `histogram`, `pie`, `violin`, `box`): `{ "x": [12, 15, 18, 22, 25, 31], "type": "histogram", "bins": 8, "showKde": true }`
- Stock OHLC candlestick: `{ "type": "candlestick", "x": ["Mon", "Tue"], "open": [100, 104], "high": [106, 108], "low": [98, 101], "close": [104, 102] }`
- 3D points/columns (`scatter3d`, `line3d`, `bar3d`): `{ "type": "scatter3d", "x": [1,2,3], "y": [4,5,6], "z": [7,8,9] }`
- 3D surface or 2D heatmap: `{ "expr3d": "sin(x)*cos(y)" }` or `{ "z": [[1,2],[3,4]] }`
- Common styling keys: `color`, `backgroundColor`, `axisColor`, `gridColor`, `textColor`, `axisStyle` (`"origin" | "frame" | "box" | "none"`), `showGrid`, `showLegend`, `legendPosition` (`"bottom" | "top" | "right" | "inside"`), `donut`, `showTrendline`, `bullColor`, `bearColor`.

## 4. Connected Code Pipelines (`add_code_card` + `add_connector`)

- Give upstream and downstream cards deterministic `id`s (e.g. `"code-1"`, `"code-2"`, `"graph-1"`) and link them via `add_connector` (`sourceId` -> `targetId`).
- Python cards automatically:
  1. Emit JSON for returned dicts, assigned plot variables, trailing expressions, or `x = [...]`, `y = [...]` variables.
  2. Receive upstream connected dicts directly via `def transform(data):`, `INPUT`, `DATA`, `PREV`, or top-level key variables (and normalized `sys.stdin` for `json.loads(sys.stdin.read().strip())`).
- Mixed-language pipelines work over `stdout` -> `stdin` across all 16 runnable languages.
