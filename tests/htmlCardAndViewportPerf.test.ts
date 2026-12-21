import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, mkdirSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { BoardState, InkPoint } from '../src/renderer/src/types/board.ts'

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(__dirname, '..')
const sharedDir = join(REPO_ROOT, 'src', 'shared')

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@shared/')) {
      const target = join(sharedDir, `${specifier.slice('@shared/'.length)}.ts`)
      return nextResolve(pathToFileURL(target).href, context)
    }
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !/\.(ts|tsx|js|mjs|cjs|json)$/.test(specifier) &&
      context.parentURL?.startsWith('file://')
    ) {
      const parentDir = dirname(fileURLToPath(context.parentURL))
      const tsCandidate = resolve(parentDir, `${specifier}.ts`)
      if (existsSync(tsCandidate)) {
        return nextResolve(pathToFileURL(tsCandidate).href, context)
      }
      const tsxCandidate = resolve(parentDir, `${specifier}.tsx`)
      if (existsSync(tsxCandidate)) {
        return nextResolve(pathToFileURL(tsxCandidate).href, context)
      }
    }
    return nextResolve(specifier, context)
  },
  load(url, context, nextLoad) {
    if (url.endsWith('.json')) {
      return {
        format: 'json',
        shortCircuit: true,
        source: readFileSync(fileURLToPath(url), 'utf8')
      }
    }
    return nextLoad(url, context)
  }
})

const { applyAgentMutationsToBoard, buildAgentBoardSnapshot } = await import(
  '../src/renderer/src/board/agentExecutor.ts'
)
const {
  computeViewportWorldBounds,
  isRectInViewport,
  getCachedKatexHtml,
  getCachedInkPath
} = await import('../src/renderer/src/board/viewportPerf.ts')
const { startCompanionServer, stopCompanionServer } = await import(
  '../src/main/companionServer.ts'
)
const { getCompanionHelp } = await import('../src/main/companionHelp.ts')
const { listBundledSkillNames, syncGlobalSkillsToDetectedApps } = await import(
  '../src/main/globalSkillInstaller.ts'
)
const { parseSkillMarkdown } = await import('../src/main/skillManager.ts')

function makeEmptyBoard(): BoardState {
  return {
    strokes: [],
    textNodes: [],
    equationNodes: [],
    shapeNodes: [],
    diagramNodes: [],
    vectorArtNodes: [],
    vectorDiagramMeta: {},
    codeNodes: [],
    videoNodes: [],
    imageNodes: [],
    scene3dNodes: [],
    graphNodes: [],
    htmlNodes: []
  }
}

const defaultExecOpts = {
  viewportCenter: { x: 500, y: 400 },
  view: { zoom: 1, panX: 0, panY: 0 },
  screenSafe: { left: 84, top: 68, right: 1200, bottom: 800 },
  fontFamily: 'jakarta' as const
}

test('add_html_card creates, preserves verbatim JS escapes, patches by cardId, moves, connects, and deletes cleanly', () => {
  const board = makeEmptyBoard()
  const rawHtml =
    '<!doctype html><html><body><script>const msg = "line1\\nline2"; document.body.textContent = msg;</script></body></html>'

  const created = applyAgentMutationsToBoard(
    board,
    [
      {
        type: 'add_html_card',
        id: 'html-wave',
        title: '3D Wave Widget',
        kind: '3d',
        html: rawHtml,
        x: 100,
        y: 120,
        width: 720,
        height: 520
      },
      {
        type: 'add_note',
        id: 'note-1',
        title: 'Intro',
        content: 'Companion note',
        x: 900,
        y: 120,
        w: 300,
        h: 180
      },
      {
        type: 'add_connector',
        sourceId: 'html-wave',
        targetId: 'note-1',
        sourcePort: 'right',
        targetPort: 'left'
      }
    ],
    { ...defaultExecOpts, honorExplicitCoords: true }
  )

  assert.equal(created.nextBoard.htmlNodes?.length, 1)
  const card = created.nextBoard.htmlNodes![0]
  assert.equal(card.id, 'html-wave')
  assert.equal(card.html, rawHtml, 'HTML/JS escape sequences must be stored verbatim')
  assert.equal(card.kind, '3d')
  assert.equal(card.w, 720)
  assert.equal(card.h, 520)

  const snap = buildAgentBoardSnapshot({
    board: created.nextBoard,
    boardId: 'sec-1',
    selectedIds: [],
    viewportCenter: { x: 500, y: 400 }
  })
  assert.equal(snap.htmlCards?.length, 1)
  assert.equal(snap.htmlCards?.[0].id, 'html-wave')
  assert.equal(snap.htmlCards?.[0].kind, '3d')
  assert.equal(snap.htmlCards?.[0].htmlLength, rawHtml.length)
  assert.equal(snap.connectors.length, 1)

  const patched = applyAgentMutationsToBoard(
    created.nextBoard,
    [
      {
        type: 'add_html_card',
        cardId: 'html-wave',
        title: '3D Wave Widget v2',
        html: '<div>Updated</div>'
      },
      {
        type: 'move_elements',
        moves: [{ id: 'html-wave', x: 240, y: 180, w: 680, h: 480 }]
      }
    ],
    { ...defaultExecOpts, honorExplicitCoords: true }
  )
  assert.equal(patched.nextBoard.htmlNodes?.length, 1)
  assert.equal(patched.nextBoard.htmlNodes![0].title, '3D Wave Widget v2')
  assert.equal(patched.nextBoard.htmlNodes![0].html, '<div>Updated</div>')
  assert.equal(patched.nextBoard.htmlNodes![0].x, 240)
  assert.equal(patched.nextBoard.htmlNodes![0].w, 680)

  const deleted = applyAgentMutationsToBoard(
    patched.nextBoard,
    [{ type: 'delete_elements', elementIds: ['html-wave'] }],
    defaultExecOpts
  )
  assert.equal(deleted.nextBoard.htmlNodes?.length, 0)
})

test('companionServer exposes vexelboard_create_html_card and help topic html', async () => {
  const help = getCompanionHelp('html')
  assert.equal(help.ok, true)
  assert.ok(help.help.includes('vexelboard_create_html_card'))
  assert.ok(getCompanionHelp('infographic').ok)

  const tempRoot = mkdtempSync(join(tmpdir(), 'vexel-html-mcp-'))
  const captured: any[] = []
  try {
    const status = await startCompanionServer({
      bridgeFilePath: join(tempRoot, 'bridge.json'),
      captureDir: join(tempRoot, 'captures'),
      onMutations: (muts) => {
        captured.push(...muts)
        return true
      }
    })

    const res = await fetch(status.mcpUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'vexelboard_create_html_card',
          arguments: {
            id: 'html-1',
            title: 'Infographic',
            kind: 'infographic',
            html: '<section><h1>Hi</h1></section>',
            width: 760,
            height: 540
          }
        }
      })
    })
    const json: any = await res.json()
    assert.equal(json.result.isError, false)
    assert.equal(captured.length, 1)
    assert.equal(captured[0].type, 'add_html_card')
    assert.equal(captured[0].kind, 'infographic')
  } finally {
    stopCompanionServer()
    rmSync(tempRoot, { recursive: true, force: true })
  }
})

test('viewportPerf computes overscan bounds, culls far cards, and caches KaTeX & ink paths', () => {
  const bounds = computeViewportWorldBounds({ zoom: 1, panX: 0, panY: 0 }, 1280, 800, 500)
  assert.equal(bounds.minX, -500)
  assert.equal(bounds.minY, -500)
  assert.equal(bounds.maxX, 1780)
  assert.equal(bounds.maxY, 1300)

  assert.equal(isRectInViewport(100, 100, 400, 300, bounds), true)
  assert.equal(isRectInViewport(-800, 100, 400, 300, bounds), true)
  assert.equal(isRectInViewport(5000, 5000, 400, 300, bounds), false)

  let katexCalls = 0
  const renderEq = (expr: string) => {
    katexCalls += 1
    return `<span class="katex">${expr}</span>`
  }
  assert.equal(getCachedKatexHtml('E=mc^2', renderEq), '<span class="katex">E=mc^2</span>')
  assert.equal(getCachedKatexHtml('E=mc^2', renderEq), '<span class="katex">E=mc^2</span>')
  assert.equal(katexCalls, 1)

  let inkCalls = 0
  const buildPath = (pts: InkPoint[], sz: number) => {
    inkCalls += 1
    return `M${pts[0][0]},${pts[0][1]}_${sz}`
  }
  const pts: InkPoint[] = [
    [0, 0, 0.5],
    [10, 10, 0.5]
  ]
  assert.equal(getCachedInkPath(pts, 4, buildPath), 'M0,0_4')
  assert.equal(getCachedInkPath(pts, 4, buildPath), 'M0,0_4')
  assert.equal(inkCalls, 1)
  assert.equal(getCachedInkPath(pts, 6, buildPath), 'M0,0_6')
  assert.equal(inkCalls, 2)
})

test('create-tutorial and create-3d-diagram skills are valid and auto-installed by globalSkillInstaller', () => {
  const skillsDir = join(REPO_ROOT, '.agents', 'skills')
  const names = listBundledSkillNames(skillsDir)
  assert.ok(names.includes('create-tutorial'))
  assert.ok(names.includes('create-3d-diagram'))
  assert.ok(names.includes('vexelboard-canvas'))
  assert.ok(names.includes('vexelboard-knowledge'))

  const tutParsed = parseSkillMarkdown(
    readFileSync(join(skillsDir, 'create-tutorial', 'SKILL.md'), 'utf8')
  )
  assert.equal(tutParsed.name, 'create-tutorial')
  assert.ok(tutParsed.description.length > 20)
  assert.equal(
    existsSync(join(skillsDir, 'create-tutorial', 'references', 'domain-blueprints.md')),
    true
  )

  const diagParsed = parseSkillMarkdown(
    readFileSync(join(skillsDir, 'create-3d-diagram', 'SKILL.md'), 'utf8')
  )
  assert.equal(diagParsed.name, 'create-3d-diagram')
  assert.ok(diagParsed.description.length > 20)

  // Verify syncing the real repo .agents/skills installs both new skills to detected temp home
  const tempRoot = mkdtempSync(join(tmpdir(), 'vexel-repo-skills-'))
  try {
    const fakeHome = join(tempRoot, 'home')
    mkdirSync(join(fakeHome, '.gemini'), { recursive: true })
    const res = syncGlobalSkillsToDetectedApps({
      platform: 'win32',
      homeDir: fakeHome,
      localAppData: join(tempRoot, 'local'),
      appData: join(tempRoot, 'roaming'),
      programFiles: join(tempRoot, 'pf'),
      bundledSkillsDir: skillsDir
    })
    assert.equal(res.ok, true)
    assert.equal(
      existsSync(join(fakeHome, '.gemini', 'config', 'skills', 'create-tutorial', 'SKILL.md')),
      true
    )
    assert.equal(
      existsSync(
        join(
          fakeHome,
          '.gemini',
          'config',
          'skills',
          'create-tutorial',
          'references',
          'domain-blueprints.md'
        )
      ),
      true
    )
    assert.equal(
      existsSync(join(fakeHome, '.gemini', 'config', 'skills', 'create-3d-diagram', 'SKILL.md')),
      true
    )
  } finally {
    rmSync(tempRoot, { recursive: true, force: true })
  }
})
