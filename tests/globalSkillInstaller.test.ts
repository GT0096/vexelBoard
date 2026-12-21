import test from 'node:test'
import assert from 'node:assert/strict'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { spawn, execFileSync } from 'node:child_process'
import { registerHooks } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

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
  }
})

const {
  detectExternalAiApps,
  mergeJsonMcpEntry,
  syncGlobalSkillsToDetectedApps,
  uninstallGlobalSkills
} = await import('../src/main/globalSkillInstaller.ts')
const { startCompanionServer, stopCompanionServer } = await import(
  '../src/main/companionServer.ts'
)
const REPO_SKILLS_DIR = join(REPO_ROOT, '.agents', 'skills')

function makeFixture() {
  const root = mkdtempSync(join(tmpdir(), 'vexel-global-skills-'))
  const homeDir = join(root, 'home')
  const localAppData = join(root, 'localAppData')
  const appData = join(root, 'appData')
  const programFiles = join(root, 'programFiles')
  const applicationsDir = join(root, 'Applications')
  const bundledSkillsDir = join(root, 'bundled-skills')

  mkdirSync(homeDir, { recursive: true })
  mkdirSync(localAppData, { recursive: true })
  mkdirSync(appData, { recursive: true })
  mkdirSync(programFiles, { recursive: true })
  mkdirSync(applicationsDir, { recursive: true })

  // Create two bundled skills with nested scripts/ and references/
  const canvasDir = join(bundledSkillsDir, 'vexelboard-canvas')
  mkdirSync(join(canvasDir, 'scripts'), { recursive: true })
  mkdirSync(join(canvasDir, 'references'), { recursive: true })
  writeFileSync(join(canvasDir, 'SKILL.md'), '---\nname: vexelboard-canvas\n---\nv1\n', 'utf8')
  writeFileSync(join(canvasDir, 'scripts', 'vexel.mjs'), 'console.log("ok")\n', 'utf8')
  writeFileSync(join(canvasDir, 'references', 'spec.md'), '# Spec\n', 'utf8')

  const knowDir = join(bundledSkillsDir, 'vexelboard-knowledge')
  mkdirSync(join(knowDir, 'scripts'), { recursive: true })
  writeFileSync(join(knowDir, 'SKILL.md'), '---\nname: vexelboard-knowledge\n---\nv1\n', 'utf8')
  writeFileSync(join(knowDir, 'scripts', 'vexel-knowledge.mjs'), 'console.log("k")\n', 'utf8')

  return {
    root,
    homeDir,
    localAppData,
    appData,
    programFiles,
    applicationsDir,
    bundledSkillsDir,
    cleanup: () => rmSync(root, { recursive: true, force: true })
  }
}

test('zero detected apps on Windows and macOS creates no global skill folders', () => {
  const f = makeFixture()
  try {
    for (const platform of ['win32', 'darwin'] as const) {
      const res = syncGlobalSkillsToDetectedApps({
        platform,
        homeDir: f.homeDir,
        localAppData: f.localAppData,
        appData: f.appData,
        programFiles: f.programFiles,
        applicationsDirs: [f.applicationsDir],
        bundledSkillsDir: f.bundledSkillsDir
      })
      assert.equal(res.ok, true)
      assert.equal(res.syncedTargets.length, 0)
      assert.ok(res.apps.every((a) => !a.detected))
      assert.equal(existsSync(join(f.homeDir, '.gemini')), false)
      assert.equal(existsSync(join(f.homeDir, '.claude')), false)
      assert.equal(existsSync(join(f.homeDir, '.codex')), false)
      assert.equal(existsSync(join(f.homeDir, '.agents')), false)
      assert.equal(existsSync(join(f.homeDir, '.chatgpt')), false)
    }
  } finally {
    f.cleanup()
  }
})

test('detects Antigravity/Gemini on Windows and macOS, including optional .gemini/skills folder', () => {
  const f = makeFixture()
  try {
    mkdirSync(join(f.localAppData, 'Programs', 'Antigravity'), { recursive: true })
    const resWin = syncGlobalSkillsToDetectedApps({
      platform: 'win32',
      homeDir: f.homeDir,
      localAppData: f.localAppData,
      appData: f.appData,
      programFiles: f.programFiles,
      bundledSkillsDir: f.bundledSkillsDir
    })
    assert.equal(resWin.ok, true)
    assert.equal(resWin.apps.find((a) => a.id === 'gemini')?.detected, true)
    assert.equal(resWin.apps.find((a) => a.id === 'claude')?.detected, false)
    assert.equal(resWin.apps.find((a) => a.id === 'openai')?.detected, false)

    assert.equal(
      existsSync(join(f.homeDir, '.gemini', 'config', 'skills', 'vexelboard-canvas', 'scripts', 'vexel.mjs')),
      true
    )
    assert.equal(
      existsSync(join(f.homeDir, '.gemini', 'config', 'skills', 'vexelboard-canvas', 'references', 'spec.md')),
      true
    )
    assert.equal(
      existsSync(join(f.homeDir, '.gemini', 'config', 'skills', 'vexelboard-knowledge', 'scripts', 'vexel-knowledge.mjs')),
      true
    )
    assert.equal(existsSync(join(f.homeDir, '.gemini', 'skills')), false)

    // If legacy ~/.gemini/skills already exists, also sync into it (e.g. macOS)
    mkdirSync(join(f.homeDir, '.gemini', 'skills'), { recursive: true })
    mkdirSync(join(f.applicationsDir, 'Antigravity.app'), { recursive: true })
    const resMac = syncGlobalSkillsToDetectedApps({
      platform: 'darwin',
      homeDir: f.homeDir,
      applicationsDirs: [f.applicationsDir],
      bundledSkillsDir: f.bundledSkillsDir
    })
    assert.equal(resMac.ok, true)
    assert.equal(
      existsSync(join(f.homeDir, '.gemini', 'skills', 'vexelboard-canvas', 'SKILL.md')),
      true
    )
    assert.equal(
      existsSync(join(f.homeDir, '.gemini', 'skills', 'vexelboard-knowledge', 'SKILL.md')),
      true
    )
  } finally {
    f.cleanup()
  }
})

test('detects Claude Desktop via Windows AppData, AnthropicClaude, MS Store Packages, and macOS .app', () => {
  const variants: Array<{
    name: string
    platform: 'win32' | 'darwin'
    setup: (f: ReturnType<typeof makeFixture>) => void
  }> = [
    {
      name: 'win32 APPDATA/Claude',
      platform: 'win32',
      setup: (f) => mkdirSync(join(f.appData, 'Claude'), { recursive: true })
    },
    {
      name: 'win32 LOCALAPPDATA/AnthropicClaude',
      platform: 'win32',
      setup: (f) => mkdirSync(join(f.localAppData, 'AnthropicClaude'), { recursive: true })
    },
    {
      name: 'win32 MS Store Packages/Claude_*',
      platform: 'win32',
      setup: (f) => mkdirSync(join(f.localAppData, 'Packages', 'Claude_pzs8sxrjxfjjc'), { recursive: true })
    },
    {
      name: 'darwin /Applications/Claude.app',
      platform: 'darwin',
      setup: (f) => mkdirSync(join(f.applicationsDir, 'Claude.app'), { recursive: true })
    }
  ]

  for (const v of variants) {
    const f = makeFixture()
    try {
      v.setup(f)
      const res = syncGlobalSkillsToDetectedApps({
        platform: v.platform,
        homeDir: f.homeDir,
        localAppData: f.localAppData,
        appData: f.appData,
        programFiles: f.programFiles,
        applicationsDirs: [f.applicationsDir],
        bundledSkillsDir: f.bundledSkillsDir
      })
      assert.equal(res.apps.find((a) => a.id === 'claude')?.detected, true, v.name)
      assert.equal(
        existsSync(join(f.homeDir, '.claude', 'skills', 'vexelboard-canvas', 'SKILL.md')),
        true,
        v.name
      )
      assert.equal(
        existsSync(join(f.homeDir, '.claude', 'skills', 'vexelboard-knowledge', 'SKILL.md')),
        true,
        v.name
      )
      assert.equal(existsSync(join(f.homeDir, '.gemini')), false, v.name)
      assert.equal(existsSync(join(f.homeDir, '.codex')), false, v.name)
    } finally {
      f.cleanup()
    }
  }
})

test('detects OpenAI ChatGPT / Codex across Windows and macOS and handles optional .chatgpt', () => {
  const variants: Array<{
    name: string
    platform: 'win32' | 'darwin'
    setup: (f: ReturnType<typeof makeFixture>) => void
    expectChatgptDir?: boolean
  }> = [
    {
      name: 'win32 MS Store OpenAI.ChatGPT-Desktop*',
      platform: 'win32',
      setup: (f) =>
        mkdirSync(join(f.localAppData, 'Packages', 'OpenAI.ChatGPT-Desktop_2p2nqsd0c76g0'), {
          recursive: true
        })
    },
    {
      name: 'win32 APPDATA/ChatGPT',
      platform: 'win32',
      setup: (f) => mkdirSync(join(f.appData, 'ChatGPT'), { recursive: true })
    },
    {
      name: 'win32 ~/.codex',
      platform: 'win32',
      setup: (f) => mkdirSync(join(f.homeDir, '.codex'), { recursive: true })
    },
    {
      name: 'darwin ChatGPT.app',
      platform: 'darwin',
      setup: (f) => mkdirSync(join(f.applicationsDir, 'ChatGPT.app'), { recursive: true })
    },
    {
      name: 'darwin Codex.app',
      platform: 'darwin',
      setup: (f) => mkdirSync(join(f.applicationsDir, 'Codex.app'), { recursive: true })
    },
    {
      name: 'darwin com.openai.chat + ~/.chatgpt',
      platform: 'darwin',
      setup: (f) => {
        mkdirSync(join(f.homeDir, 'Library', 'Application Support', 'com.openai.chat'), {
          recursive: true
        })
        mkdirSync(join(f.homeDir, '.chatgpt'), { recursive: true })
      },
      expectChatgptDir: true
    }
  ]

  for (const v of variants) {
    const f = makeFixture()
    try {
      v.setup(f)
      const res = syncGlobalSkillsToDetectedApps({
        platform: v.platform,
        homeDir: f.homeDir,
        localAppData: f.localAppData,
        appData: f.appData,
        programFiles: f.programFiles,
        applicationsDirs: [f.applicationsDir],
        bundledSkillsDir: f.bundledSkillsDir
      })
      assert.equal(res.apps.find((a) => a.id === 'openai')?.detected, true, v.name)
      assert.equal(
        existsSync(join(f.homeDir, '.codex', 'skills', 'vexelboard-canvas', 'SKILL.md')),
        true,
        v.name
      )
      assert.equal(
        existsSync(join(f.homeDir, '.agents', 'skills', 'vexelboard-knowledge', 'SKILL.md')),
        true,
        v.name
      )
      assert.equal(
        existsSync(join(f.homeDir, '.chatgpt', 'skills', 'vexelboard-canvas', 'SKILL.md')),
        Boolean(v.expectChatgptDir),
        v.name
      )
    } finally {
      f.cleanup()
    }
  }
})

test('multi-app sync updates stale files idempotently and uninstall removes only Vexelboard skills', () => {
  const f = makeFixture()
  try {
    mkdirSync(join(f.homeDir, '.gemini'), { recursive: true })
    mkdirSync(join(f.homeDir, '.claude'), { recursive: true })
    mkdirSync(join(f.homeDir, '.codex'), { recursive: true })

    // Pre-seed an unrelated third-party skill in each folder
    const thirdPartyPaths = [
      join(f.homeDir, '.gemini', 'config', 'skills', 'other-skill'),
      join(f.homeDir, '.claude', 'skills', 'other-skill'),
      join(f.homeDir, '.codex', 'skills', 'other-skill'),
      join(f.homeDir, '.agents', 'skills', 'other-skill')
    ]
    for (const p of thirdPartyPaths) {
      mkdirSync(p, { recursive: true })
      writeFileSync(join(p, 'SKILL.md'), 'keep me\n', 'utf8')
    }

    // First sync
    syncGlobalSkillsToDetectedApps({
      platform: 'win32',
      homeDir: f.homeDir,
      localAppData: f.localAppData,
      appData: f.appData,
      programFiles: f.programFiles,
      bundledSkillsDir: f.bundledSkillsDir
    })

    // Add a stale file inside a synced Vexelboard skill and bump source SKILL.md to v2
    const staleFile = join(f.homeDir, '.claude', 'skills', 'vexelboard-canvas', 'stale.txt')
    writeFileSync(staleFile, 'old', 'utf8')
    writeFileSync(
      join(f.bundledSkillsDir, 'vexelboard-canvas', 'SKILL.md'),
      '---\nname: vexelboard-canvas\n---\nv2\n',
      'utf8'
    )

    // Second sync should overwrite v1 -> v2 and prune stale.txt while keeping other-skill
    const second = syncGlobalSkillsToDetectedApps({
      platform: 'win32',
      homeDir: f.homeDir,
      localAppData: f.localAppData,
      appData: f.appData,
      programFiles: f.programFiles,
      bundledSkillsDir: f.bundledSkillsDir
    })
    assert.equal(second.ok, true)
    assert.equal(existsSync(staleFile), false)
    assert.ok(
      readFileSync(
        join(f.homeDir, '.claude', 'skills', 'vexelboard-canvas', 'SKILL.md'),
        'utf8'
      ).includes('v2')
    )

    const detected = detectExternalAiApps({
      platform: 'win32',
      homeDir: f.homeDir,
      localAppData: f.localAppData,
      appData: f.appData,
      programFiles: f.programFiles,
      bundledSkillsDir: f.bundledSkillsDir
    })
    for (const app of detected) {
      assert.equal(app.detected, true)
      assert.deepEqual(app.installedSkills, ['vexelboard-canvas', 'vexelboard-knowledge'])
    }

    // Uninstall removes only Vexelboard skills, never third-party skills
    const un = uninstallGlobalSkills({
      homeDir: f.homeDir,
      bundledSkillsDir: f.bundledSkillsDir
    })
    assert.equal(un.errors.length, 0)
    assert.ok(un.removedPaths.length >= 8)
    for (const p of thirdPartyPaths) {
      assert.equal(existsSync(join(p, 'SKILL.md')), true)
    }
    assert.equal(existsSync(join(f.homeDir, '.gemini', 'config', 'skills', 'vexelboard-canvas')), false)
    assert.equal(existsSync(join(f.homeDir, '.claude', 'skills', 'vexelboard-knowledge')), false)
    assert.equal(existsSync(join(f.homeDir, '.codex', 'skills', 'vexelboard-canvas')), false)
    assert.equal(existsSync(join(f.homeDir, '.agents', 'skills', 'vexelboard-knowledge')), false)
  } finally {
    f.cleanup()
  }
})

test('repo bundled skills are self-contained and use skill-relative script invocations', () => {
  const canvasScript = join(REPO_SKILLS_DIR, 'vexelboard-canvas', 'scripts', 'vexel.mjs')
  const knowScript = join(REPO_SKILLS_DIR, 'vexelboard-knowledge', 'scripts', 'vexel-knowledge.mjs')
  assert.equal(existsSync(canvasScript), true)
  assert.equal(existsSync(knowScript), true)

  const canvasMd = readFileSync(join(REPO_SKILLS_DIR, 'vexelboard-canvas', 'SKILL.md'), 'utf8')
  const knowMd = readFileSync(join(REPO_SKILLS_DIR, 'vexelboard-knowledge', 'SKILL.md'), 'utf8')

  assert.equal(canvasMd.includes('node .agents/skills/vexelboard-canvas/scripts/vexel.mjs'), false)
  assert.ok(canvasMd.includes('<skill-dir>/scripts/vexel.mjs'))
  assert.ok(canvasMd.includes('Claude'))
  assert.ok(canvasMd.includes('ChatGPT'))

  assert.equal(knowMd.includes('node .agents/skills/vexelboard-canvas/scripts/vexel.mjs'), false)
  assert.ok(knowMd.includes('<skill-dir>/scripts/vexel-knowledge.mjs'))
  assert.ok(knowMd.includes('Claude'))
  assert.ok(knowMd.includes('ChatGPT'))

  const stdioBridge = join(REPO_SKILLS_DIR, 'vexelboard-canvas', 'scripts', 'vexel-mcp-stdio.mjs')
  assert.equal(existsSync(stdioBridge), true)
})

test('registers MCP configs for Antigravity, Claude Code, Claude Desktop, and OpenAI Codex safely', () => {
  const f = makeFixture()
  try {
    mkdirSync(join(f.homeDir, '.gemini', 'config'), { recursive: true })
    mkdirSync(join(f.homeDir, '.claude'), { recursive: true })
    mkdirSync(join(f.appData, 'Claude'), { recursive: true })
    mkdirSync(join(f.homeDir, '.codex'), { recursive: true })

    // Seed existing configs with unrelated entries
    writeFileSync(
      join(f.homeDir, '.gemini', 'config', 'mcp_config.json'),
      JSON.stringify({ mcpServers: { existing: { url: 'http://example.com/mcp' } } }, null, 2),
      'utf8'
    )
    writeFileSync(
      join(f.homeDir, '.claude.json'),
      JSON.stringify({ theme: 'dark', mcpServers: { other: { type: 'http', url: 'http://other/mcp' } } }, null, 2),
      'utf8'
    )
    writeFileSync(
      join(f.appData, 'Claude', 'claude_desktop_config.json'),
      JSON.stringify({ mcpServers: { fs: { command: 'npx', args: ['-y', 'fs'] } } }, null, 2),
      'utf8'
    )
    writeFileSync(
      join(f.homeDir, '.codex', 'config.toml'),
      'model = "gpt-5"\n\n[mcp_servers.other]\nurl = "http://other/mcp"\n',
      'utf8'
    )

    const res = syncGlobalSkillsToDetectedApps({
      platform: 'win32',
      homeDir: f.homeDir,
      localAppData: f.localAppData,
      appData: f.appData,
      programFiles: f.programFiles,
      bundledSkillsDir: f.bundledSkillsDir,
      mcpUrl: 'http://127.0.0.1:45790/mcp'
    })
    assert.equal(res.ok, true)
    assert.equal(res.mcpUpdatedFiles.length, 4)

    const geminiMcp = JSON.parse(
      readFileSync(join(f.homeDir, '.gemini', 'config', 'mcp_config.json'), 'utf8')
    )
    assert.deepEqual(geminiMcp.mcpServers.existing, { url: 'http://example.com/mcp' })
    assert.deepEqual(geminiMcp.mcpServers.vexelboard, { url: 'http://127.0.0.1:45790/mcp' })

    const claudeCode = JSON.parse(readFileSync(join(f.homeDir, '.claude.json'), 'utf8'))
    assert.equal(claudeCode.theme, 'dark')
    assert.deepEqual(claudeCode.mcpServers.other, { type: 'http', url: 'http://other/mcp' })
    assert.deepEqual(claudeCode.mcpServers.vexelboard, {
      type: 'http',
      url: 'http://127.0.0.1:45790/mcp'
    })

    const claudeDesktop = JSON.parse(
      readFileSync(join(f.appData, 'Claude', 'claude_desktop_config.json'), 'utf8')
    )
    assert.deepEqual(claudeDesktop.mcpServers.fs, { command: 'npx', args: ['-y', 'fs'] })
    assert.equal(claudeDesktop.mcpServers.vexelboard.command, 'node')
    assert.ok(Array.isArray(claudeDesktop.mcpServers.vexelboard.args))
    assert.ok(claudeDesktop.mcpServers.vexelboard.args[0].endsWith('vexel-mcp-stdio.mjs'))

    const codexToml = readFileSync(join(f.homeDir, '.codex', 'config.toml'), 'utf8')
    assert.ok(codexToml.includes('model = "gpt-5"'))
    assert.ok(codexToml.includes('[mcp_servers.other]'))
    assert.ok(codexToml.includes('[mcp_servers.vexelboard]\nurl = "http://127.0.0.1:45790/mcp"'))

    for (const app of res.apps) {
      assert.equal(app.mcpRegistered, true, `Expected mcpRegistered=true for ${app.id}`)
    }

    // Corrupt JSON must NOT be overwritten
    const corruptPath = join(f.homeDir, '.gemini', 'config', 'mcp_config.json')
    writeFileSync(corruptPath, '{invalid json', 'utf8')
    const corruptRes = mergeJsonMcpEntry(corruptPath, { url: 'http://127.0.0.1:45790/mcp' })
    assert.equal(corruptRes.ok, false)
    assert.equal(readFileSync(corruptPath, 'utf8'), '{invalid json')

    // Restore valid JSON, then verify uninstall removes only vexelboard entries
    writeFileSync(
      corruptPath,
      JSON.stringify(geminiMcp, null, 2),
      'utf8'
    )
    const un = uninstallGlobalSkills({
      platform: 'win32',
      homeDir: f.homeDir,
      appData: f.appData,
      bundledSkillsDir: f.bundledSkillsDir
    })
    assert.equal(un.errors.length, 0)
    assert.equal(un.removedMcpConfigs.length, 4)

    const geminiAfter = JSON.parse(readFileSync(corruptPath, 'utf8'))
    assert.equal(geminiAfter.mcpServers.vexelboard, undefined)
    assert.deepEqual(geminiAfter.mcpServers.existing, { url: 'http://example.com/mcp' })

    const claudeAfter = JSON.parse(readFileSync(join(f.homeDir, '.claude.json'), 'utf8'))
    assert.equal(claudeAfter.mcpServers.vexelboard, undefined)
    assert.deepEqual(claudeAfter.mcpServers.other, { type: 'http', url: 'http://other/mcp' })

    const desktopAfter = JSON.parse(
      readFileSync(join(f.appData, 'Claude', 'claude_desktop_config.json'), 'utf8')
    )
    assert.equal(desktopAfter.mcpServers.vexelboard, undefined)
    assert.deepEqual(desktopAfter.mcpServers.fs, { command: 'npx', args: ['-y', 'fs'] })

    const codexAfter = readFileSync(join(f.homeDir, '.codex', 'config.toml'), 'utf8')
    assert.equal(codexAfter.includes('[mcp_servers.vexelboard]'), false)
    assert.ok(codexAfter.includes('[mcp_servers.other]'))
    assert.ok(codexAfter.includes('model = "gpt-5"'))
  } finally {
    f.cleanup()
  }
})

test('vexel-mcp-stdio.mjs bridges stdin/stdout JSON-RPC to live companionServer /mcp', async () => {
  const f = makeFixture()
  const bridgeFilePath = join(f.root, 'bridge.json')
  const captureDir = join(f.root, 'captures')
  const stdioScript = join(REPO_SKILLS_DIR, 'vexelboard-canvas', 'scripts', 'vexel-mcp-stdio.mjs')

  try {
    const status = await startCompanionServer({
      bridgeFilePath,
      captureDir,
      onMutations: () => true
    })

    const child = spawn(process.execPath, [stdioScript], {
      env: {
        ...process.env,
        USERPROFILE: f.homeDir,
        HOME: f.homeDir,
        VEXELBOARD_MCP_URL: status.mcpUrl
      },
      stdio: ['pipe', 'pipe', 'pipe']
    })

    let stdout = ''
    let stderr = ''
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk) => {
      stdout += chunk
    })
    child.stderr.on('data', (chunk) => {
      stderr += chunk
    })

    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })}\n`)
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`)
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} })}\n`)
    child.stdin.end()

    const exitCode = await new Promise<number | null>((resolveExit) => {
      child.on('close', resolveExit)
    })
    assert.equal(exitCode, 0, stderr)

    const lines = stdout
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .map((l) => JSON.parse(l))

    assert.equal(lines.length, 2, `Expected 2 JSON-RPC responses, got: ${stdout}`)
    assert.equal(lines[0].id, 1)
    assert.equal(lines[0].result.serverInfo.name, 'vexelboard-companion')
    assert.equal(lines[1].id, 2)
    assert.ok(lines[1].result.tools.some((t: any) => t.name === 'vexelboard_add_note'))
  } finally {
    stopCompanionServer()
    f.cleanup()
  }
})

if (process.platform === 'win32') {
  test('build/win/configure-mcp.ps1 installs, preserves siblings, writes UTF-8 without BOM, and uninstalls cleanly', () => {
    const f = makeFixture()
    const psScript = join(REPO_ROOT, 'build', 'win', 'configure-mcp.ps1')
    try {
      mkdirSync(join(f.homeDir, '.gemini', 'config'), { recursive: true })
      mkdirSync(join(f.appData, 'Claude'), { recursive: true })
      mkdirSync(join(f.homeDir, '.codex'), { recursive: true })

      writeFileSync(
        join(f.homeDir, '.gemini', 'config', 'mcp_config.json'),
        JSON.stringify({ mcpServers: { sibling: { url: 'http://sibling/mcp' } } }),
        'utf8'
      )
      writeFileSync(
        join(f.homeDir, '.codex', 'config.toml'),
        'model = "gpt-5"\n\n[mcp_servers.sibling]\nurl = "http://sibling/mcp"\n',
        'utf8'
      )

      execFileSync('powershell.exe', [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        psScript,
        '-Action',
        'install',
        '-HomeDir',
        f.homeDir,
        '-AppDataDir',
        f.appData,
        '-McpUrl',
        'http://127.0.0.1:45789/mcp',
        '-Gemini',
        '1',
        '-Claude',
        '1',
        '-OpenAI',
        '1'
      ])

      const geminiPath = join(f.homeDir, '.gemini', 'config', 'mcp_config.json')
      const rawGeminiBuf = readFileSync(geminiPath)
      assert.equal(
        rawGeminiBuf[0] === 0xef && rawGeminiBuf[1] === 0xbb && rawGeminiBuf[2] === 0xbf,
        false,
        'PowerShell script must write UTF-8 without BOM'
      )
      const geminiJson = JSON.parse(rawGeminiBuf.toString('utf8'))
      assert.deepEqual(geminiJson.mcpServers.sibling, { url: 'http://sibling/mcp' })
      assert.deepEqual(geminiJson.mcpServers.vexelboard, { url: 'http://127.0.0.1:45789/mcp' })

      const claudeDesktop = JSON.parse(
        readFileSync(join(f.appData, 'Claude', 'claude_desktop_config.json'), 'utf8')
      )
      assert.equal(claudeDesktop.mcpServers.vexelboard.command, 'node')
      assert.ok(
        Array.isArray(claudeDesktop.mcpServers.vexelboard.args),
        'claude_desktop_config.json args must be a JSON array, not a bare string'
      )

      const codexToml = readFileSync(join(f.homeDir, '.codex', 'config.toml'), 'utf8')
      assert.ok(codexToml.includes('[mcp_servers.vexelboard]'))
      assert.ok(codexToml.includes('[mcp_servers.sibling]'))

      execFileSync('powershell.exe', [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        psScript,
        '-Action',
        'uninstall',
        '-HomeDir',
        f.homeDir,
        '-AppDataDir',
        f.appData
      ])

      const geminiAfter = JSON.parse(readFileSync(geminiPath, 'utf8'))
      assert.equal(geminiAfter.mcpServers.vexelboard, undefined)
      assert.deepEqual(geminiAfter.mcpServers.sibling, { url: 'http://sibling/mcp' })

      const codexAfter = readFileSync(join(f.homeDir, '.codex', 'config.toml'), 'utf8')
      assert.equal(codexAfter.includes('[mcp_servers.vexelboard]'), false)
      assert.ok(codexAfter.includes('[mcp_servers.sibling]'))
    } finally {
      f.cleanup()
    }
  })
}
