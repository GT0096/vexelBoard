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
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  detectExternalAiApps,
  syncGlobalSkillsToDetectedApps,
  uninstallGlobalSkills
} from '../src/main/globalSkillInstaller.ts'

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(__dirname, '..')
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
})
