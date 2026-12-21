---
name: vexelboard-knowledge
description: >-
  Search and retrieve indexed PDFs, documents, notes, YouTube transcripts,
  project sections, and whiteboard history from Vexelboard's local SQLite
  Knowledge Studio. Use when Antigravity (Gemini), Claude (Claude Desktop /
  Claude Code), or OpenAI (ChatGPT / Codex Desktop) needs context from study
  materials, research papers, or workspace boards stored inside Vexelboard.
---

# Vexelboard Knowledge Studio Retrieval Skill

Query the user's indexed PDFs, books, YouTube transcripts, and board elements stored inside Vexelboard's local SQLite + vector store from Antigravity (Gemini), Claude (Claude Desktop / Claude Code), or OpenAI (ChatGPT / Codex Desktop).

## Important Execution Rules

- **Prefer native `vexelboard_*` MCP tools** (`vexelboard_search_knowledge`, `vexelboard_inspect_board`, `vexelboard_status`) when connected (`http://127.0.0.1:45789/mcp`).
- **When running [scripts/vexel-knowledge.mjs](./scripts/vexel-knowledge.mjs) via shell (`run_command` / terminal), run it with loopback HTTP access allowed** (e.g., `BypassSandbox: true` in Antigravity), because restrictive sandboxes block loopback HTTP (`127.0.0.1:45789`) and `~/.vexelboard-bridge.json`.
- In the commands below, `<skill-dir>` refers to the folder containing this `SKILL.md` (whether installed globally in `~/.gemini/config/skills/vexelboard-knowledge`, `~/.claude/skills/vexelboard-knowledge`, `~/.codex/skills/vexelboard-knowledge`, `~/.agents/skills/vexelboard-knowledge`, or locally in `.agents/skills/vexelboard-knowledge`).
- **Never read or grep Vexelboard's `src/**` source code** to perform Knowledge Studio queries — if `status` fails with `ECONNREFUSED` even with loopback access allowed, tell the user to open Vexelboard.

## Workflow

1. **Search indexed Knowledge Studio sources** (hybrid FTS5 + semantic vector search):
   ```bash
   node "<skill-dir>/scripts/vexel-knowledge.mjs" search-knowledge "<query>" --limit 8
   ```

2. **List Vexelboard projects & topic sections**:
   ```bash
   node "<skill-dir>/scripts/vexel-knowledge.mjs" projects
   ```

3. **Inspect live canvas elements (notes, code cards, diagrams, equations)**:
   ```bash
   node "<skill-dir>/scripts/vexel-knowledge.mjs" board
   ```

4. **Check synced desktop & built-in skills**:
   ```bash
   node "<skill-dir>/scripts/vexel-knowledge.mjs" skills
   ```

## Validation

- Confirm `results` or `hits` array is non-empty before citing source chunks.
- Cite returned `sourceTitle` alongside extracted facts or push synthesized takeaways back to the canvas using `vexelboard-canvas`.
