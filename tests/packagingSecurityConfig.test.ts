import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const ROOT = path.resolve(import.meta.dirname, '..')

test('package.json specifies structured author identity and Windows certificate helper script', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
  assert.equal(typeof pkg.author, 'object')
  assert.equal(pkg.author.name, 'Vexelboard')
  assert.ok(pkg.scripts['cert:win'] && pkg.scripts['cert:win'].includes('generate-dev-cert.ps1'))
})

test('electron-builder.yml configures Windows Authenticode and macOS Hardened Runtime / notarization hooks', () => {
  const yml = fs.readFileSync(path.join(ROOT, 'electron-builder.yml'), 'utf8')
  assert.ok(yml.includes('afterPack: scripts/afterPack-mac.cjs'))
  assert.ok(yml.includes('afterSign: scripts/notarize-mac.cjs'))
  assert.ok(yml.includes('hardenedRuntime: true'))
  assert.equal(yml.includes('notarize: false'), false)
  assert.ok(/\bsign:\s*false\b/.test(yml))

  assert.ok(yml.includes('requestedExecutionLevel: asInvoker'))
  assert.ok(yml.includes('signtoolOptions:'))
  assert.ok(yml.includes('publisherName:'))
  assert.ok(yml.includes('signingHashAlgorithms:'))
  assert.ok(yml.includes('rfc3161TimeStampServer:'))
  assert.ok(yml.includes('signAndEditExecutable: true'))
})

test('build/entitlements.mac.plist includes Hardened Runtime entitlements required by Electron & native SQLite addons', () => {
  const plist = fs.readFileSync(path.join(ROOT, 'build', 'entitlements.mac.plist'), 'utf8')
  for (const key of [
    'com.apple.security.cs.allow-jit',
    'com.apple.security.cs.allow-unsigned-executable-memory',
    'com.apple.security.cs.allow-dyld-environment-variables',
    'com.apple.security.cs.disable-library-validation',
    'com.apple.security.network.client',
    'com.apple.security.files.user-selected.read-write',
    'com.apple.security.device.camera',
    'com.apple.security.device.audio-input'
  ]) {
    assert.ok(plist.includes(`<key>${key}</key>`), `Missing entitlement ${key}`)
  }
})

test('afterPack-mac and notarize-mac export async hooks that safely no-op outside macOS or without credentials', async () => {
  const afterPackMod = require(path.join(ROOT, 'scripts', 'afterPack-mac.cjs'))
  const notarizeMod = require(path.join(ROOT, 'scripts', 'notarize-mac.cjs'))

  assert.equal(typeof afterPackMod.default, 'function')
  assert.equal(typeof notarizeMod.default, 'function')

  // Verify empty-string GitHub Secret env vars are stripped so app-builder-lib never resolves "" as projectDir
  const prevCsc = process.env.CSC_LINK
  const prevPwd = process.env.CSC_KEY_PASSWORD
  const prevAppleId = process.env.APPLE_ID
  process.env.CSC_LINK = ''
  process.env.CSC_KEY_PASSWORD = '   '
  delete process.env.APPLE_ID
  try {
    await afterPackMod.default({ electronPlatformName: 'win32', appOutDir: ROOT, packager: { appInfo: { productFilename: 'Vexelboard' } } })
    assert.equal('CSC_LINK' in process.env, false)
    assert.equal('CSC_KEY_PASSWORD' in process.env, false)

    await notarizeMod.default({ electronPlatformName: 'win32', appOutDir: ROOT, packager: { appInfo: { productFilename: 'Vexelboard' } } })

    process.env.CSC_LINK = ''
    await notarizeMod.default({ electronPlatformName: 'darwin', appOutDir: ROOT, packager: { appInfo: { productFilename: 'Vexelboard' } } })
    assert.equal('CSC_LINK' in process.env, false)
  } finally {
    if (prevCsc !== undefined) process.env.CSC_LINK = prevCsc
    else delete process.env.CSC_LINK
    if (prevPwd !== undefined) process.env.CSC_KEY_PASSWORD = prevPwd
    else delete process.env.CSC_KEY_PASSWORD
    if (prevAppleId !== undefined) process.env.APPLE_ID = prevAppleId
    else delete process.env.APPLE_ID
  }

  // Verify PowerShell cert helper & CI workflow reference expected security vars & empty-var unset guard
  const ps1 = fs.readFileSync(path.join(ROOT, 'scripts', 'generate-dev-cert.ps1'), 'utf8')
  assert.ok(ps1.includes('New-SelfSignedCertificate'))
  assert.ok(ps1.includes('CodeSigningCert'))

  const workflow = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'release.yml'), 'utf8')
  assert.ok(workflow.includes('WIN_CSC_LINK'))
  assert.ok(workflow.includes('APPLE_API_KEY'))
  assert.ok(workflow.includes('unset "$var"'))
  assert.ok(workflow.includes('codesign --verify --deep --strict'))
})

test('installers bundle skills via extraResources and auto-install global skills for Antigravity, Claude, and OpenAI/ChatGPT', () => {
  const yml = fs.readFileSync(path.join(ROOT, 'electron-builder.yml'), 'utf8')
  assert.ok(yml.includes('extraResources:'))
  assert.ok(yml.includes('from: .agents/skills'))
  assert.ok(yml.includes('to: skills'))

  const nsh = fs.readFileSync(path.join(ROOT, 'build', 'installer.nsh'), 'utf8')
  assert.ok(nsh.includes('Function vbInstallGlobalSkills'))
  assert.ok(nsh.includes('Call vbInstallGlobalSkills'))
  assert.ok(nsh.includes('$INSTDIR\\resources\\skills'))
  assert.ok(nsh.includes('$R0\\.gemini\\config\\skills'))
  assert.ok(nsh.includes('$R0\\.claude\\skills'))
  assert.ok(nsh.includes('$R0\\.codex\\skills'))
  assert.ok(nsh.includes('$R0\\.agents\\skills'))
  assert.ok(nsh.includes('Packages\\Claude_*'))
  assert.ok(nsh.includes('Packages\\OpenAI.ChatGPT-Desktop*'))
  assert.ok(nsh.includes('${IfNot} ${isUpdated}'))
  assert.ok(nsh.includes('un.vbRemoveSkillFromAllTargets'))

  const macScript = fs.readFileSync(path.join(ROOT, 'build', 'mac', 'Vexelboard-Setup.command'), 'utf8')
  assert.equal(macScript.includes('\r\n'), false, 'macOS setup script must use LF line endings')
  assert.ok(macScript.includes('install_global_skills'))
  assert.ok(macScript.includes('uninstall_global_skills'))
  assert.ok(macScript.includes('Contents/Resources/skills'))
  assert.ok(macScript.includes('Antigravity.app'))
  assert.ok(macScript.includes('Claude.app'))
  assert.ok(macScript.includes('ChatGPT.app'))
  assert.ok(macScript.includes('Codex.app'))
  assert.ok(macScript.includes('$HOME/.gemini/config/skills'))
  assert.ok(macScript.includes('$HOME/.claude/skills'))
  assert.ok(macScript.includes('$HOME/.codex/skills'))
  assert.ok(macScript.includes('$HOME/.agents/skills'))
  assert.ok(macScript.includes('merge_json_mcp_entry'))
  assert.ok(macScript.includes('upsert_codex_toml_mcp'))
  assert.ok(macScript.includes('mcp_config.json'))
  assert.ok(macScript.includes('.claude.json'))
  assert.ok(macScript.includes('claude_desktop_config.json'))
  assert.ok(macScript.includes('config.toml'))

  assert.ok(nsh.includes('configure-mcp.ps1'))
  const psMcp = fs.readFileSync(path.join(ROOT, 'build', 'win', 'configure-mcp.ps1'), 'utf8')
  assert.ok(psMcp.includes('UTF8Encoding($false)'))

  const gitignore = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8')
  assert.ok(gitignore.includes('.agents/*'))
  assert.ok(gitignore.includes('!.agents/skills/'))
})

test('GitHub Pages website in docs/ and updated docs cover downloads, skills, HTML renderer, and MCP', () => {
  for (const rel of [
    'docs/index.html',
    'docs/styles.css',
    'docs/app.js',
    'docs/logo.svg',
    'docs/favicon.svg',
    'docs/.nojekyll',
    '.github/workflows/pages.yml'
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing ${rel}`)
  }

  const yml = fs.readFileSync(path.join(ROOT, 'electron-builder.yml'), 'utf8')
  assert.ok(yml.includes("!docs/*"), 'electron-builder.yml should exclude docs/ from desktop binaries')

  const html = fs.readFileSync(path.join(ROOT, 'docs', 'index.html'), 'utf8')
  for (const token of [
    'Vexelboard-latest-Setup.exe',
    'Vexelboard-latest-arm64.dmg',
    'Vexelboard-latest-x64.dmg',
    '/create-tutorial',
    '/create-3d-diagram',
    'vexelboard_create_html_card',
    'Antigravity',
    'Claude',
    'OpenAI',
    './styles.css',
    './app.js',
    './logo.svg'
  ]) {
    assert.ok(html.includes(token), `docs/index.html missing ${token}`)
  }

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8')
  const wiki = fs.readFileSync(path.join(ROOT, 'wiki', 'User-Guide.md'), 'utf8')
  for (const docToken of ['/create-tutorial', '/create-3d-diagram', 'vexelboard_create_html_card', 'gt0096.github.io/vexelBoard']) {
    assert.ok(readme.includes(docToken), `README.md missing ${docToken}`)
    assert.ok(wiki.includes(docToken), `wiki/User-Guide.md missing ${docToken}`)
  }

  const pagesWorkflow = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'pages.yml'), 'utf8')
  for (const wfToken of [
    'actions/configure-pages@v5',
    'actions/upload-pages-artifact@v3',
    'actions/deploy-pages@v4',
    'workflow_dispatch',
    'path: docs',
    'node --check docs/app.js'
  ]) {
    assert.ok(pagesWorkflow.includes(wfToken), `pages.yml missing ${wfToken}`)
  }
})
