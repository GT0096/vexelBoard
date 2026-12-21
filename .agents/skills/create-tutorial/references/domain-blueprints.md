# Domain Visual Blueprints for `/create-tutorial`

Choose the visual grammar, storytelling arc, and interactive widgets best suited to the lecture's discipline.

## 1. Physics, Chemistry, Biology & Earth Sciences
- **Story arc:** Observation / paradox → Governing law → Microscopic mechanism → Macroscopic consequence → Lab / real-world example.
- **Visuals:**
  - Interactive HTML Canvas/SVG 3D simulations with parameter knobs (e.g., pendulum/wave/orbital/optics/gas laws, enzyme kinetics, action potential, plate tectonics).
  - `SpatialScene` / `svg_path` reaction energy profiles, free-body diagrams, cellular cascades, molecular conformations.
  - KaTeX derivations + `vexelboard_create_graph` for plots/phase diagrams/`surface3d`.

## 2. Engineering (Mechanical, Electrical, Civil, Chemical, Aerospace)
- **Story arc:** Design problem & constraints → System architecture → Governing equations & trade-offs → Failure modes / safety margins → Worked sizing calculation.
- **Visuals:**
  - Circuit/control-loop/PID/truss/heat-exchanger interactive HTML widget with sliders (e.g., damping ratio, resistor values, beam load, pressure).
  - ReactFlow system block diagram with animated signal flows.
  - Worked sizing calculation in runnable Python Code Card wired to a response Graph Card.

## 3. Mathematics & Statistics
- **Story arc:** Geometric intuition → Formal definition → Proof sketch (visual steps) → Special/counter-examples → Applications.
- **Visuals:**
  - Interactive HTML visualization (eigenvectors, gradient descent, Fourier series, confidence intervals, Bayes updating with live sliders).
  - KaTeX equation progression cards.
  - `vexelboard_create_graph` (`function`, `histogram`, `violin`, `box`, `heatmap`, `surface3d`).

## 4. Computer Science, AI & Software Systems
- **Story arc:** Bottleneck / naive approach → Core data structure or algorithm → Step-by-step execution trace → Time/space complexity → Production trade-offs.
- **Visuals:**
  - `SpatialScene` `cell_strip` diagrams (arrays, stacks, queues, trees, memory layouts).
  - ReactFlow architecture / distributed pipeline / sequence diagrams.
  - Runnable Python/JS Code Cards piped into downstream Code Cards & Graph Cards.
  - Interactive HTML visualizers (attention matrix heatmaps, B-tree/graph traversal steppers, cache eviction simulators).

## 5. Medicine, Clinical Sciences & Pharmacology
- **Story arc:** Clinical presentation → Pathophysiology → Mechanism of action (MOA) / PK-PD → Diagnostic & treatment algorithm → Contraindications, adverse effects & clinical pearls.
- **Visuals:**
  - ReactFlow diagnostic/triage algorithm & differential diagnosis decision tree.
  - Interactive HTML dose-response / half-life / receptor binding simulator or anatomical/organ-system infographic.
  - Structured comparison table HTML widget (drug classes, side effects, interactions, biomarkers).

## 6. Law & Case Analysis
- **Story arc:** Legal issue & factual context → Controlling rule / statute → Precedent & doctrinal test → Application (IRAC/CREAC) → Holding, exceptions & counter-arguments.
- **Visuals:**
  - ReactFlow statutory/element test flowchart (with Yes/No branches and burden of proof annotations).
  - Timeline infographic HTML card tracing precedent evolution or case procedural history.
  - Side-by-side matrix HTML card comparing majority vs. dissent, plaintiff vs. defendant arguments, or jurisdictional splits.

## 7. Audit, Internal Controls & Risk Compliance
- **Story arc:** Risk/assertion → Control objective → Control design & walkthrough → Testing procedure & sampling → Deficiency evaluation & remediation.
- **Visuals:**
  - Swimlane / ReactFlow process-to-control map (preventive vs. detective controls, segregation of duties).
  - Interactive HTML Risk Heat Matrix (Likelihood × Impact) and materiality/sample-size calculator with sliders.
  - Worked audit workpaper / exception summary note.

## 8. Tax & Regulatory Compliance
- **Story arc:** Taxable event / nexus → Statutory rule & exclusions → Step-by-step computation schedule → Deductions/credits/treaties → Deadlines, filing forms & audit traps.
- **Visuals:**
  - ReactFlow eligibility & residency/nexus decision tree.
  - Interactive HTML tax-bracket / waterfall / effective-rate calculator with live income sliders.
  - Clean computation schedule infographic (Gross → Adjustments → Taxable Base → Credits → Net Payable).

## 9. Commerce, Accounting & Business Strategy
- **Story arc:** Business event / market question → Core framework/standard (GAAP/IFRS/Porter/unit economics) → Double-entry or value flow → KPI impact → Strategic recommendation.
- **Visuals:**
  - Interactive HTML Three-Statement Flow / T-Account visualizer showing how a transaction flows through Income Statement → Balance Sheet → Cash Flow.
  - Infographic HTML cards for unit economics (CAC/LTV/payback), SWOT/Porter's Five Forces, funnel conversion, or breakeven slider charts.

## 10. Finance, Derivatives & Quantitative Trading
- **Story arc:** Market thesis / pricing intuition → Payoff & cash-flow structure → Pricing / risk formula (DCF, CAPM, Greeks, Sharpe) → Scenario & sensitivity analysis → Execution, sizing & risk traps.
- **Visuals:**
  - `vexelboard_create_graph` (`candlestick` OHLC, `area`, `heatmap`, `surface3d` volatility surface).
  - Interactive HTML Options Payoff / Greeks / DCF / Kelly-criterion simulator with spot, vol, time-to-expiry, and rate sliders.
  - Runnable Python backtest/risk pipeline wired directly to a Graph Card.

## 11. Economics, Social Sciences, History & Humanities
- **Story arc:** Historical/societal question → Competing frameworks/theories → Timeline & causal drivers → Evidence & primary sources → Modern implications & open debates.
- **Visuals:**
  - Interactive HTML era timeline, supply-and-demand equilibrium shifter with policy knobs (price ceiling/tax/subsidy), or comparative school-of-thought matrix.
