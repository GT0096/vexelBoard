#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

function resolveBridgeUrl() {
  const bridgeFile = join(homedir(), '.vexelboard-bridge.json')
  if (existsSync(bridgeFile)) {
    try {
      const data = JSON.parse(readFileSync(bridgeFile, 'utf8'))
      if (data?.baseUrl && typeof data.baseUrl === 'string') {
        return data.baseUrl.replace(/\/+$/, '')
      }
    } catch {
      // fallback to default
    }
  }
  return process.env.VEXELBOARD_BRIDGE_URL || 'http://127.0.0.1:45789'
}

function parseArgs(argv) {
  const flags = {}
  const positional = []
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]
    if (token.startsWith('--')) {
      const key = token.slice(2)
      const next = argv[i + 1]
      if (next !== undefined && !next.startsWith('--')) {
        flags[key] = next
        i++
      } else {
        flags[key] = 'true'
      }
    } else {
      positional.push(token)
    }
  }
  return { command: positional[0] || 'status', positional: positional.slice(1), flags }
}

function readJsonArg(raw) {
  if (!raw) throw new Error('Expected --json <inline_json_or_@file>')
  if (raw.startsWith('@')) {
    return JSON.parse(readFileSync(raw.slice(1), 'utf8'))
  }
  if (existsSync(raw)) {
    return JSON.parse(readFileSync(raw, 'utf8'))
  }
  return JSON.parse(raw)
}

async function request(baseUrl, path, init) {
  let res
  try {
    res = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers || {})
      }
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    throw new Error(
      `Could not reach Vexelboard companion bridge at ${baseUrl} (${msg}). Make sure Vexelboard is open and run this CLI outside the sandbox (BypassSandbox: true) for loopback HTTP access. Do NOT inspect Vexelboard source code as a workaround.`,
      { cause: err }
    )
  }
  const text = await res.text()
  let json
  try {
    json = JSON.parse(text)
  } catch {
    json = { ok: res.ok, raw: text }
  }
  if (!res.ok) {
    throw new Error(json?.error || `HTTP ${res.status}: ${text}`)
  }
  return json
}

function parseNumberFlag(raw) {
  if (raw === undefined) return undefined
  const n = Number(raw)
  return Number.isFinite(n) ? n : undefined
}

function parseIdsFlag(raw) {
  if (!raw) return undefined
  const list = String(raw)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  return list.length > 0 ? list : undefined
}

async function main() {
  const baseUrl = resolveBridgeUrl()
  const { command, positional, flags } = parseArgs(process.argv.slice(2))

  let result
  switch (command) {
    case 'help': {
      const topic = flags.topic || positional[0] || 'all'
      result = await request(baseUrl, `/api/help?topic=${encodeURIComponent(topic)}`)
      break
    }
    case 'status':
      result = await request(baseUrl, '/api/status')
      break
    case 'board':
      result = await request(baseUrl, '/api/board')
      break
    case 'capture-selection':
      result = await request(baseUrl, '/api/selection-image')
      break
    case 'capture-board': {
      const mode = flags.mode || positional[0] || 'board'
      const params = new URLSearchParams({ mode: String(mode) })
      if (flags['include-base64'] === 'true' || flags.includeBase64 === 'true') {
        params.set('includeBase64', '1')
      }
      if (mode === 'region') {
        const rx = parseNumberFlag(flags.x)
        const ry = parseNumberFlag(flags.y)
        const rw = parseNumberFlag(flags.w) ?? parseNumberFlag(flags.width)
        const rh = parseNumberFlag(flags.h) ?? parseNumberFlag(flags.height)
        if (rx === undefined || ry === undefined || rw === undefined || rh === undefined) {
          throw new Error('Usage: capture-board --mode region --x <x> --y <y> --w <w> --h <h>')
        }
        params.set('x', String(rx))
        params.set('y', String(ry))
        params.set('w', String(rw))
        params.set('h', String(rh))
      }
      result = await request(baseUrl, `/api/board-image?${params.toString()}`)
      break
    }
    case 'capture-viewport': {
      const params = new URLSearchParams({ mode: 'viewport' })
      if (flags['include-base64'] === 'true' || flags.includeBase64 === 'true') {
        params.set('includeBase64', '1')
      }
      result = await request(baseUrl, `/api/board-image?${params.toString()}`)
      break
    }
    case 'projects':
      result = await request(baseUrl, '/api/projects')
      break
    case 'skills':
      result = await request(baseUrl, '/api/skills')
      break
    case 'move-elements': {
      let moves
      if (flags.json) {
        const parsed = readJsonArg(flags.json)
        moves = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.moves) ? parsed.moves : []
      } else {
        const targetId = flags.id || positional[0]
        if (!targetId) {
          throw new Error('Usage: move-elements --id <elementOrGroupId> [--x N --y N | --dx N --dy N] [--w N --h N] (or --json \'[{"id":"...","x":100,"y":200}]\')')
        }
        const x = parseNumberFlag(flags.x)
        const y = parseNumberFlag(flags.y)
        const dx = parseNumberFlag(flags.dx)
        const dy = parseNumberFlag(flags.dy)
        const w = parseNumberFlag(flags.w) ?? parseNumberFlag(flags.width)
        const h = parseNumberFlag(flags.h) ?? parseNumberFlag(flags.height)
        moves = [
          {
            id: String(targetId),
            ...(x !== undefined ? { x } : {}),
            ...(y !== undefined ? { y } : {}),
            ...(dx !== undefined ? { dx } : {}),
            ...(dy !== undefined ? { dy } : {}),
            ...(w !== undefined ? { w } : {}),
            ...(h !== undefined ? { h } : {})
          }
        ]
      }
      if (!Array.isArray(moves) || moves.length === 0) {
        throw new Error('Expected at least one move entry in move-elements')
      }
      result = await request(baseUrl, '/api/board/mutate', {
        method: 'POST',
        body: JSON.stringify({
          type: 'move_elements',
          moves
        })
      })
      break
    }
    case 'delete-elements': {
      const elementIds = parseIdsFlag(flags.ids || positional.join(','))
      if (!elementIds) throw new Error('Usage: delete-elements --ids id1,id2')
      result = await request(baseUrl, '/api/board/mutate', {
        method: 'POST',
        body: JSON.stringify({
          type: 'delete_elements',
          elementIds
        })
      })
      break
    }
    case 'search-knowledge': {
      const query = flags.query || positional.join(' ')
      if (!query) throw new Error('Usage: search-knowledge "<query>"')
      result = await request(baseUrl, '/api/knowledge/search', {
        method: 'POST',
        body: JSON.stringify({
          query,
          limit: flags.limit ? Number(flags.limit) : 6
        })
      })
      break
    }
    case 'add-note': {
      const payload = flags.json ? readJsonArg(flags.json) : {}
      const rawContent = flags.content ?? payload.content ?? positional.join(' ')
      const content = typeof rawContent === 'string' ? rawContent.replace(/\\n/g, '\n') : ''
      if (!content) throw new Error('Usage: add-note --title "..." --content "..." [--id note-1 --x 100 --y 100 --w 340 --h 220]')
      const x = parseNumberFlag(flags.x) ?? payload.x
      const y = parseNumberFlag(flags.y) ?? payload.y
      const w = parseNumberFlag(flags.w) ?? parseNumberFlag(flags.width) ?? payload.w ?? payload.width
      const h = parseNumberFlag(flags.h) ?? parseNumberFlag(flags.height) ?? payload.h ?? payload.height
      const id = flags.id || payload.id
      result = await request(baseUrl, '/api/board/mutate', {
        method: 'POST',
        body: JSON.stringify({
          type: 'add_note',
          ...(id ? { id: String(id) } : {}),
          title: flags.title ?? payload.title,
          content,
          color: flags.color ?? payload.color,
          ...(x !== undefined ? { x } : {}),
          ...(y !== undefined ? { y } : {}),
          ...(w !== undefined ? { w } : {}),
          ...(h !== undefined ? { h } : {})
        })
      })
      break
    }
    case 'add-equation': {
      const payload = flags.json ? readJsonArg(flags.json) : {}
      const latex = flags.latex ?? payload.latex ?? positional.join(' ')
      if (!latex) throw new Error('Usage: add-equation --title "..." --latex "..." [--id eq-1 --x 100 --y 100 --w 300 --h 96]')
      const x = parseNumberFlag(flags.x) ?? payload.x
      const y = parseNumberFlag(flags.y) ?? payload.y
      const w = parseNumberFlag(flags.w) ?? parseNumberFlag(flags.width) ?? payload.w ?? payload.width
      const h = parseNumberFlag(flags.h) ?? parseNumberFlag(flags.height) ?? payload.h ?? payload.height
      const id = flags.id || payload.id
      result = await request(baseUrl, '/api/board/mutate', {
        method: 'POST',
        body: JSON.stringify({
          type: 'add_equation',
          ...(id ? { id: String(id) } : {}),
          title: flags.title ?? payload.title,
          latex,
          ...(x !== undefined ? { x } : {}),
          ...(y !== undefined ? { y } : {}),
          ...(w !== undefined ? { w } : {}),
          ...(h !== undefined ? { h } : {})
        })
      })
      break
    }
    case 'add-code': {
      const payload = flags.json ? readJsonArg(flags.json) : null
      const cardId = flags.id || payload?.id
      const w = parseNumberFlag(flags.w) ?? parseNumberFlag(flags.width) ?? payload?.w ?? payload?.width
      const h = parseNumberFlag(flags.h) ?? parseNumberFlag(flags.height) ?? payload?.h ?? payload?.height
      if (payload && Array.isArray(payload.tabs)) {
        result = await request(baseUrl, '/api/board/mutate', {
          method: 'POST',
          body: JSON.stringify({
            type: 'add_code_card',
            ...(cardId ? { id: String(cardId) } : {}),
            title: payload.title || flags.title || 'Code Pipeline',
            language: payload.language || payload.tabs[0]?.language || 'python',
            code: payload.code || payload.tabs[0]?.code || '# pipeline',
            pipelineMode: payload.pipelineMode ?? true,
            tabs: payload.tabs,
            x: parseNumberFlag(flags.x) ?? payload.x,
            y: parseNumberFlag(flags.y) ?? payload.y,
            ...(w !== undefined ? { w } : {}),
            ...(h !== undefined ? { h } : {})
          })
        })
        break
      }
      const code = ((flags.code ?? payload?.code) || positional.join(' ')).replace(/\\n/g, '\n')
      if (!code) throw new Error('Usage: add-code --title "app.py" --language python --code "..." [--id code-1 --x 100 --y 100 --w 520 --h 400] (or --json @pipeline.json)')
      result = await request(baseUrl, '/api/board/mutate', {
        method: 'POST',
        body: JSON.stringify({
          type: 'add_code_card',
          ...(cardId ? { id: String(cardId) } : {}),
          title: flags.title || payload?.title || 'snippet.py',
          language: flags.language || payload?.language || 'python',
          code,
          x: parseNumberFlag(flags.x) ?? payload?.x,
          y: parseNumberFlag(flags.y) ?? payload?.y,
          ...(w !== undefined ? { w } : {}),
          ...(h !== undefined ? { h } : {})
        })
      })
      break
    }
    case 'add-graph': {
      const payload = flags.json ? readJsonArg(flags.json) : {}
      const replaceElementIds = parseIdsFlag(flags['replace-ids'])
      const mutations = [
        {
          type: 'add_graph_card',
          ...(flags.id || payload.id ? { id: String(flags.id || payload.id) } : {}),
          ...(flags['card-id'] || payload.cardId ? { cardId: String(flags['card-id'] || payload.cardId) } : {}),
          ...(flags.title || payload.title ? { title: String(flags.title || payload.title) } : {}),
          ...(flags.type || payload.chartType ? { chartType: String(flags.type || payload.chartType) } : {}),
          ...(payload.spec ? { spec: payload.spec } : {}),
          ...(payload.data ? { data: payload.data } : !payload.spec && Object.keys(payload).length > 0 ? { data: payload } : {}),
          ...(parseNumberFlag(flags.x) ?? payload.x !== undefined ? { x: parseNumberFlag(flags.x) ?? payload.x } : {}),
          ...(parseNumberFlag(flags.y) ?? payload.y !== undefined ? { y: parseNumberFlag(flags.y) ?? payload.y } : {}),
          ...(parseNumberFlag(flags.width) ?? payload.width !== undefined ? { width: parseNumberFlag(flags.width) ?? payload.width } : {}),
          ...(parseNumberFlag(flags.height) ?? payload.height !== undefined ? { height: parseNumberFlag(flags.height) ?? payload.height } : {})
        }
      ]
      const targetGraphId = String(flags.id || payload.id || `graph-${Date.now().toString(36)}`)
      if (!flags.id && !payload.id && flags['connect-from']) {
        mutations[0].id = targetGraphId
      }
      if (flags['connect-from']) {
        mutations.push({
          type: 'add_connector',
          sourceId: String(flags['connect-from']),
          targetId: targetGraphId,
          sourcePort: 'right',
          targetPort: 'left',
          color: '#06b6d4',
          animated: true
        })
      }
      result = await request(baseUrl, '/api/board/mutate', {
        method: 'POST',
        body: JSON.stringify({ replaceElementIds, mutations })
      })
      break
    }
    case 'add-pipeline': {
      const payload = readJsonArg(flags.json)
      const stages = Array.isArray(payload.stages) ? payload.stages : []
      if (stages.length === 0) {
        throw new Error('Usage: add-pipeline --json \'{"stages":[{"title":"1_load.py","code":"..."},{"title":"2_process.py","code":"..."}],"graph":{"chartType":"line"}}\'')
      }
      const mutations = []
      const runStamp = Date.now().toString(36)
      const stageIds = stages.map((st, idx) => String(st.id || `pipe-${runStamp}-${idx + 1}`))
      stages.forEach((st, idx) => {
        mutations.push({
          type: 'add_code_card',
          id: stageIds[idx],
          title: st.title || `Stage ${idx + 1}`,
          language: st.language || 'python',
          code: String(st.code || ''),
          ...(typeof st.x === 'number' ? { x: st.x } : {}),
          ...(typeof st.y === 'number' ? { y: st.y } : {}),
          ...(typeof st.w === 'number' ? { w: st.w } : {}),
          ...(typeof st.h === 'number' ? { h: st.h } : {})
        })
      })
      for (let i = 0; i < stageIds.length - 1; i++) {
        mutations.push({
          type: 'add_connector',
          sourceId: stageIds[i],
          targetId: stageIds[i + 1],
          sourcePort: 'right',
          targetPort: 'left',
          routing: 'orthogonal',
          color: '#06b6d4',
          animated: true
        })
      }
      if (payload.graph) {
        const g = payload.graph
        const graphId = String(g.id || `graph-${runStamp}`)
        mutations.push({
          type: 'add_graph_card',
          id: graphId,
          ...(g.title ? { title: g.title } : {}),
          ...(g.chartType ? { chartType: g.chartType } : {}),
          ...(g.data ? { data: g.data } : {}),
          ...(g.spec ? { spec: g.spec } : {}),
          ...(typeof g.x === 'number' ? { x: g.x } : {}),
          ...(typeof g.y === 'number' ? { y: g.y } : {}),
          ...(typeof g.width === 'number' ? { width: g.width } : {}),
          ...(typeof g.height === 'number' ? { height: g.height } : {})
        })
        mutations.push({
          type: 'add_connector',
          sourceId: stageIds[stageIds.length - 1],
          targetId: graphId,
          sourcePort: 'right',
          targetPort: 'left',
          routing: 'orthogonal',
          color: '#06b6d4',
          animated: true
        })
      }
      if (payload.scene3d) {
        const s3 = payload.scene3d
        const sceneId = String(s3.id || `s3d-${runStamp}`)
        mutations.push({
          type: 'add_3d_scene',
          id: sceneId,
          ...(s3.title ? { title: s3.title } : {}),
          ...(s3.preset ? { preset: s3.preset } : {}),
          ...(s3.scene ? { scene: s3.scene } : {}),
          immersed: s3.immersed ?? true,
          ...(typeof s3.x === 'number' ? { x: s3.x } : {}),
          ...(typeof s3.y === 'number' ? { y: s3.y } : {}),
          ...(typeof s3.width === 'number' ? { width: s3.width } : {}),
          ...(typeof s3.height === 'number' ? { height: s3.height } : {})
        })
        mutations.push({
          type: 'add_connector',
          sourceId: stageIds[stageIds.length - 1],
          targetId: sceneId,
          sourcePort: 'right',
          targetPort: 'left',
          routing: 'orthogonal',
          color: '#06b6d4',
          animated: true
        })
      }
      result = await request(baseUrl, '/api/board/mutate', {
        method: 'POST',
        body: JSON.stringify({ mutations })
      })
      break
    }
    case 'add-3d': {
      const payload = flags.json ? readJsonArg(flags.json) : {}
      const scene = payload.scene || (Array.isArray(payload.elements) || payload.preset ? payload : undefined)
      const preset = flags.preset || payload.preset || (!scene ? positional[0] : undefined)
      const replaceElementIds = parseIdsFlag(flags['replace-ids'])
      result = await request(baseUrl, '/api/board/mutate', {
        method: 'POST',
        body: JSON.stringify({
          replaceElementIds,
          mutations: [
            {
              type: 'add_3d_scene',
              ...(flags.id || payload.id ? { id: String(flags.id || payload.id) } : {}),
              title: flags.title || payload.title || scene?.title,
              preset,
              scene,
              immersed: flags.framed === 'true' ? false : (payload.immersed ?? true),
              x: parseNumberFlag(flags.x) ?? payload.x,
              y: parseNumberFlag(flags.y) ?? payload.y,
              width: parseNumberFlag(flags.width) ?? payload.width,
              height: parseNumberFlag(flags.height) ?? payload.height
            }
          ]
        })
      })
      break
    }
    case 'add-diagram': {
      const payload = readJsonArg(flags.json)
      const replaceElementIds = parseIdsFlag(flags['replace-ids'])
      const id = flags.id || payload.id
      result = await request(baseUrl, '/api/board/mutate', {
        method: 'POST',
        body: JSON.stringify({
          replaceElementIds,
          mutations: [
            {
              type: 'add_reactflow_diagram',
              ...(id ? { id: String(id) } : {}),
              title: payload.title || flags.title || 'Diagram',
              diagramType: payload.diagramType || 'flowchart',
              direction: payload.direction || 'TB',
              animated: Boolean(payload.animated),
              nodes: payload.nodes || [],
              edges: payload.edges || [],
              x: parseNumberFlag(flags.x) ?? payload.x,
              y: parseNumberFlag(flags.y) ?? payload.y
            }
          ]
        })
      })
      break
    }
    case 'add-scene': {
      const payload = readJsonArg(flags.json)
      const scene = payload.scene || payload
      const replaceElementIds = parseIdsFlag(flags['replace-ids'])
      const id = flags.id || payload.id
      result = await request(baseUrl, '/api/board/mutate', {
        method: 'POST',
        body: JSON.stringify({
          replaceElementIds,
          mutations: [
            {
              type: 'add_spatial_scene',
              ...(id ? { id: String(id) } : {}),
              title: payload.title || scene.title || flags.title,
              scene,
              x: parseNumberFlag(flags.x) ?? payload.x,
              y: parseNumberFlag(flags.y) ?? payload.y,
              width: parseNumberFlag(flags.width) ?? payload.width,
              height: parseNumberFlag(flags.height) ?? payload.height
            }
          ]
        })
      })
      break
    }
    case 'add-html': {
      const payload = flags.json ? readJsonArg(flags.json) : {}
      const html =
        typeof flags.file === 'string' && flags.file
          ? readFileSync(flags.file, 'utf8')
          : typeof flags.html === 'string'
            ? flags.html
            : typeof payload.html === 'string'
              ? payload.html
              : ''
      if (!html.trim()) {
        throw new Error(
          'Usage: add-html (--file <path.html> | --html "<...>" | --json \'{"html":"..."}\') [--title "..."] [--kind 3d|infographic] [--id html-1] [--card-id html-1] [--frameless] [--color "#..."] [--x N --y N --width N --height N] [--replace-ids a,b]'
        )
      }
      const id = flags.id || payload.id
      const cardId = flags['card-id'] || flags.cardId || payload.cardId
      const replaceElementIds = parseIdsFlag(flags['replace-ids'])
      result = await request(baseUrl, '/api/board/mutate', {
        method: 'POST',
        body: JSON.stringify({
          replaceElementIds,
          mutations: [
            {
              type: 'add_html_card',
              ...(id ? { id: String(id) } : {}),
              ...(cardId ? { cardId: String(cardId) } : {}),
              title: flags.title ?? payload.title ?? 'Interactive HTML',
              html,
              ...(flags.kind || payload.kind ? { kind: String(flags.kind || payload.kind) } : {}),
              ...(flags.color || payload.color
                ? { color: String(flags.color || payload.color) }
                : {}),
              ...(flags.frameless === 'true' || payload.frameless === true
                ? { frameless: true }
                : {}),
              ...((parseNumberFlag(flags.x) ?? payload.x) !== undefined
                ? { x: parseNumberFlag(flags.x) ?? payload.x }
                : {}),
              ...((parseNumberFlag(flags.y) ?? payload.y) !== undefined
                ? { y: parseNumberFlag(flags.y) ?? payload.y }
                : {}),
              ...((parseNumberFlag(flags.width) ?? parseNumberFlag(flags.w) ?? payload.width) !== undefined
                ? { width: parseNumberFlag(flags.width) ?? parseNumberFlag(flags.w) ?? payload.width }
                : {}),
              ...((parseNumberFlag(flags.height) ?? parseNumberFlag(flags.h) ?? payload.height) !== undefined
                ? { height: parseNumberFlag(flags.height) ?? parseNumberFlag(flags.h) ?? payload.height }
                : {})
            }
          ]
        })
      })
      break
    }
    case 'connect': {
      const fromId = flags.from || flags.source || positional[0]
      const toId = flags.to || flags.target || positional[1]
      if (!fromId || !toId) {
        throw new Error('Usage: connect --from <sourceId> --to <targetId> [--from-port right] [--to-port left] [--routing orthogonal] [--label "..."]')
      }
      result = await request(baseUrl, '/api/board/mutate', {
        method: 'POST',
        body: JSON.stringify({
          type: 'add_connector',
          sourceId: String(fromId),
          targetId: String(toId),
          ...(flags['from-port'] ? { sourcePort: String(flags['from-port']) } : {}),
          ...(flags['to-port'] ? { targetPort: String(flags['to-port']) } : {}),
          ...(flags.routing ? { routing: String(flags.routing) } : {}),
          ...(flags.color ? { color: String(flags.color) } : {}),
          ...(flags.label ? { label: String(flags.label) } : {}),
          animated: flags.animated === 'false' ? false : true
        })
      })
      break
    }
    default:
      throw new Error(
        `Unknown command "${command}". Supported: status, board, capture-selection, capture-board, capture-viewport, projects, skills, search-knowledge, move-elements, delete-elements, add-note, add-equation, add-code, add-graph, add-pipeline, add-diagram, add-scene, add-3d, add-html, connect`
      )
  }

  console.log(JSON.stringify(result, null, 2))
}

main().catch((err) => {
  console.error(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }))
  process.exit(1)
})
