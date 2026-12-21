import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type {
  DetectedExternalAiApp,
  ExternalAiAppId,
  GlobalSkillSyncResult
} from '../shared/ipc'

export interface GlobalSkillEnv {
  platform?: NodeJS.Platform
  homeDir?: string
  localAppData?: string
  appData?: string
  programFiles?: string
  applicationsDirs?: string[]
  bundledSkillsDir?: string
  mcpUrl?: string
  nodeCommand?: string
}

interface ResolvedEnv {
  platform: NodeJS.Platform
  homeDir: string
  localAppData: string
  appData: string
  programFiles: string
  applicationsDirs: string[]
  bundledSkillsDir: string
  mcpUrl: string
  nodeCommand: string
}

const DEFAULT_MCP_URL = 'http://127.0.0.1:45789/mcp'
const FALLBACK_BUNDLED_SKILL_NAMES = ['vexelboard-canvas', 'vexelboard-knowledge']

function safeExists(targetPath: string): boolean {
  if (!targetPath) return false
  try {
    return existsSync(targetPath)
  } catch {
    return false
  }
}

function findMatchingChildByPrefix(parentDir: string, prefix: string): string | null {
  if (!parentDir || !safeExists(parentDir)) return null
  const lowerPrefix = prefix.toLowerCase()
  try {
    const entries = readdirSync(parentDir, { withFileTypes: true })
    for (const ent of entries) {
      if (ent.name.toLowerCase().startsWith(lowerPrefix)) {
        return join(parentDir, ent.name)
      }
    }
  } catch {
    // ignore unreadable directory
  }
  return null
}

function firstExistingPath(candidates: Array<string | null | undefined>): string[] {
  const hits: string[] = []
  for (const c of candidates) {
    if (c && safeExists(c)) {
      hits.push(c)
    }
  }
  return hits
}

function resolveNodeCommand(platform: NodeJS.Platform, override?: string): string {
  if (override && override.trim()) return override.trim()
  if (platform === 'darwin') {
    for (const candidate of ['/opt/homebrew/bin/node', '/usr/local/bin/node', '/usr/bin/node']) {
      if (safeExists(candidate)) return candidate
    }
  }
  return 'node'
}

export function resolveBundledSkillsDir(opts?: {
  bundledSkillsDir?: string
  workspaceDir?: string
}): string {
  if (opts?.bundledSkillsDir && safeExists(opts.bundledSkillsDir)) {
    return opts.bundledSkillsDir
  }
  const resPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath
  if (resPath) {
    const packagedDir = join(resPath, 'skills')
    if (safeExists(packagedDir)) {
      return packagedDir
    }
  }
  const workspaceDir = opts?.workspaceDir || process.cwd()
  return join(workspaceDir, '.agents', 'skills')
}

function resolveEnv(env?: GlobalSkillEnv): ResolvedEnv {
  const platform = env?.platform ?? process.platform
  const homeDir = env?.homeDir ?? homedir()
  const localAppData =
    env?.localAppData ?? (platform === 'win32' ? process.env.LOCALAPPDATA || '' : '')
  const appData = env?.appData ?? (platform === 'win32' ? process.env.APPDATA || '' : '')
  const programFiles =
    env?.programFiles ?? (platform === 'win32' ? process.env.ProgramFiles || '' : '')
  const applicationsDirs =
    env?.applicationsDirs ??
    (platform === 'darwin' ? ['/Applications', join(homeDir, 'Applications')] : [])
  const bundledSkillsDir = resolveBundledSkillsDir({ bundledSkillsDir: env?.bundledSkillsDir })
  const mcpUrl = (env?.mcpUrl || DEFAULT_MCP_URL).trim() || DEFAULT_MCP_URL
  const nodeCommand = resolveNodeCommand(platform, env?.nodeCommand)
  return {
    platform,
    homeDir,
    localAppData,
    appData,
    programFiles,
    applicationsDirs,
    bundledSkillsDir,
    mcpUrl,
    nodeCommand
  }
}

export function listBundledSkillNames(bundledDir: string): string[] {
  if (!bundledDir || !safeExists(bundledDir)) return []
  try {
    return readdirSync(bundledDir, { withFileTypes: true })
      .filter((ent) => ent.isDirectory() && safeExists(join(bundledDir, ent.name, 'SKILL.md')))
      .map((ent) => ent.name)
      .sort()
  } catch {
    return []
  }
}

function listInstalledSkillsInDirs(targetDirs: string[], bundledNames: string[]): string[] {
  const candidateNames = bundledNames.length > 0 ? bundledNames : FALLBACK_BUNDLED_SKILL_NAMES
  const installed = new Set<string>()
  for (const dir of targetDirs) {
    if (!safeExists(dir)) continue
    for (const name of candidateNames) {
      if (safeExists(join(dir, name, 'SKILL.md'))) {
        installed.add(name)
      }
    }
  }
  return Array.from(installed).sort()
}

export function getAllKnownGlobalSkillTargetDirs(homeDir: string): string[] {
  if (!homeDir) return []
  return [
    join(homeDir, '.gemini', 'config', 'skills'),
    join(homeDir, '.gemini', 'skills'),
    join(homeDir, '.claude', 'skills'),
    join(homeDir, '.codex', 'skills'),
    join(homeDir, '.agents', 'skills'),
    join(homeDir, '.chatgpt', 'skills')
  ]
}

function getClaudeDesktopConfigDir(r: ResolvedEnv): string | null {
  if (r.platform === 'win32') {
    return r.appData ? join(r.appData, 'Claude') : null
  }
  if (r.platform === 'darwin') {
    return join(r.homeDir, 'Library', 'Application Support', 'Claude')
  }
  return join(r.homeDir, '.config', 'Claude')
}

function readJsonObjectSafe(filePath: string): { ok: true; data: Record<string, any> } | { ok: false; error: string } {
  if (!safeExists(filePath)) return { ok: true, data: {} }
  let raw = ''
  try {
    raw = readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')
  } catch (err) {
    return {
      ok: false,
      error: `Failed reading ${filePath}: ${err instanceof Error ? err.message : String(err)}`
    }
  }
  if (!raw.trim()) return { ok: true, data: {} }
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: `Refusing to overwrite non-object JSON config: ${filePath}` }
    }
    return { ok: true, data: parsed as Record<string, any> }
  } catch {
    return { ok: false, error: `Refusing to overwrite invalid JSON config: ${filePath}` }
  }
}

export function hasJsonMcpEntry(filePath: string): boolean {
  if (!safeExists(filePath)) return false
  const parsed = readJsonObjectSafe(filePath)
  if (!parsed.ok) return false
  const servers = parsed.data.mcpServers
  return Boolean(
    servers &&
      typeof servers === 'object' &&
      !Array.isArray(servers) &&
      Object.prototype.hasOwnProperty.call(servers, 'vexelboard')
  )
}

export function mergeJsonMcpEntry(
  filePath: string,
  entry: Record<string, unknown>
): { ok: boolean; error?: string } {
  const parsed = readJsonObjectSafe(filePath)
  if (!parsed.ok) {
    return { ok: false, error: parsed.error }
  }
  const root = parsed.data
  if (!root.mcpServers || typeof root.mcpServers !== 'object' || Array.isArray(root.mcpServers)) {
    root.mcpServers = {}
  }
  root.mcpServers.vexelboard = entry
  try {
    mkdirSync(dirname(filePath), { recursive: true })
    writeFileSync(filePath, `${JSON.stringify(root, null, 2)}\n`, 'utf8')
    return { ok: true }
  } catch (err) {
    return {
      ok: false,
      error: `Failed writing ${filePath}: ${err instanceof Error ? err.message : String(err)}`
    }
  }
}

export function removeJsonMcpEntry(
  filePath: string
): { ok: boolean; removed: boolean; error?: string } {
  if (!safeExists(filePath)) return { ok: true, removed: false }
  const parsed = readJsonObjectSafe(filePath)
  if (!parsed.ok) return { ok: false, removed: false, error: parsed.error }
  const servers = parsed.data.mcpServers
  if (
    !servers ||
    typeof servers !== 'object' ||
    Array.isArray(servers) ||
    !Object.prototype.hasOwnProperty.call(servers, 'vexelboard')
  ) {
    return { ok: true, removed: false }
  }
  delete servers.vexelboard
  try {
    writeFileSync(filePath, `${JSON.stringify(parsed.data, null, 2)}\n`, 'utf8')
    return { ok: true, removed: true }
  } catch (err) {
    return {
      ok: false,
      removed: false,
      error: `Failed updating ${filePath}: ${err instanceof Error ? err.message : String(err)}`
    }
  }
}

function findCodexVexelboardSection(lines: string[]): { startIdx: number; endIdx: number } {
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*\[mcp_servers\.vexelboard\]\s*$/.test(lines[i])) {
      let endIdx = lines.length
      for (let j = i + 1; j < lines.length; j++) {
        if (/^\s*\[/.test(lines[j])) {
          endIdx = j
          break
        }
      }
      return { startIdx: i, endIdx }
    }
  }
  return { startIdx: -1, endIdx: lines.length }
}

export function hasCodexTomlMcpEntry(filePath: string): boolean {
  if (!safeExists(filePath)) return false
  try {
    const content = readFileSync(filePath, 'utf8').replace(/\r\n?/g, '\n')
    const { startIdx } = findCodexVexelboardSection(content.split('\n'))
    return startIdx >= 0
  } catch {
    return false
  }
}

export function upsertCodexTomlMcpEntry(
  filePath: string,
  mcpUrl: string
): { ok: boolean; error?: string } {
  const escapedUrl = mcpUrl.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  let content = ''
  if (safeExists(filePath)) {
    try {
      content = readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
    } catch (err) {
      return {
        ok: false,
        error: `Failed reading ${filePath}: ${err instanceof Error ? err.message : String(err)}`
      }
    }
  }

  const lines = content.length > 0 ? content.split('\n') : []
  const { startIdx, endIdx } = findCodexVexelboardSection(lines)
  let outText = ''

  if (startIdx >= 0) {
    let foundUrl = false
    for (let k = startIdx + 1; k < endIdx; k++) {
      if (/^\s*url\s*=/.test(lines[k])) {
        lines[k] = `url = "${escapedUrl}"`
        foundUrl = true
        break
      }
    }
    if (!foundUrl) {
      lines.splice(startIdx + 1, 0, `url = "${escapedUrl}"`)
    }
    outText = `${lines.join('\n').replace(/\n+$/, '')}\n`
  } else {
    const trimmed = content.replace(/\n+$/, '')
    outText =
      trimmed.length > 0
        ? `${trimmed}\n\n[mcp_servers.vexelboard]\nurl = "${escapedUrl}"\n`
        : `[mcp_servers.vexelboard]\nurl = "${escapedUrl}"\n`
  }

  try {
    mkdirSync(dirname(filePath), { recursive: true })
    writeFileSync(filePath, outText, 'utf8')
    return { ok: true }
  } catch (err) {
    return {
      ok: false,
      error: `Failed writing ${filePath}: ${err instanceof Error ? err.message : String(err)}`
    }
  }
}

export function removeCodexTomlMcpEntry(
  filePath: string
): { ok: boolean; removed: boolean; error?: string } {
  if (!safeExists(filePath)) return { ok: true, removed: false }
  let content = ''
  try {
    content = readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  } catch (err) {
    return {
      ok: false,
      removed: false,
      error: `Failed reading ${filePath}: ${err instanceof Error ? err.message : String(err)}`
    }
  }
  const lines = content.split('\n')
  const { startIdx, endIdx } = findCodexVexelboardSection(lines)
  if (startIdx < 0) return { ok: true, removed: false }

  lines.splice(startIdx, endIdx - startIdx)
  let outText = lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+|\n+$/g, '')
  if (outText.length > 0) outText += '\n'

  try {
    writeFileSync(filePath, outText, 'utf8')
    return { ok: true, removed: true }
  } catch (err) {
    return {
      ok: false,
      removed: false,
      error: `Failed updating ${filePath}: ${err instanceof Error ? err.message : String(err)}`
    }
  }
}

function getAllKnownMcpConfigPaths(opts: {
  homeDir: string
  platform: NodeJS.Platform
  appData?: string
}): { jsonPaths: string[]; codexTomlPath: string } {
  const jsonPaths = [
    join(opts.homeDir, '.gemini', 'config', 'mcp_config.json'),
    join(opts.homeDir, '.claude.json')
  ]
  if (opts.platform === 'win32') {
    const appData = opts.appData ?? process.env.APPDATA ?? ''
    if (appData) {
      jsonPaths.push(join(appData, 'Claude', 'claude_desktop_config.json'))
    }
  } else if (opts.platform === 'darwin') {
    jsonPaths.push(
      join(opts.homeDir, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json')
    )
  } else {
    jsonPaths.push(join(opts.homeDir, '.config', 'Claude', 'claude_desktop_config.json'))
  }
  return {
    jsonPaths,
    codexTomlPath: join(opts.homeDir, '.codex', 'config.toml')
  }
}

export function detectExternalAiApps(env?: GlobalSkillEnv): DetectedExternalAiApp[] {
  const r = resolveEnv(env)
  const bundledNames = listBundledSkillNames(r.bundledSkillsDir)
  const apps: DetectedExternalAiApp[] = []

  // 1. Google Antigravity / Gemini
  const geminiChecks: Array<string | null> = [join(r.homeDir, '.gemini')]
  if (r.platform === 'win32') {
    if (r.localAppData) {
      geminiChecks.push(join(r.localAppData, 'Programs', 'Antigravity'))
      geminiChecks.push(join(r.localAppData, 'Antigravity'))
    }
    if (r.appData) geminiChecks.push(join(r.appData, 'Antigravity'))
    if (r.programFiles) geminiChecks.push(join(r.programFiles, 'Antigravity'))
  } else if (r.platform === 'darwin') {
    for (const appDir of r.applicationsDirs) {
      geminiChecks.push(join(appDir, 'Antigravity.app'))
    }
    geminiChecks.push(join(r.homeDir, 'Library', 'Application Support', 'Antigravity'))
  } else {
    geminiChecks.push(join(r.homeDir, '.config', 'Antigravity'))
  }
  const geminiDetectedBy = firstExistingPath(geminiChecks)
  const geminiTargets = [join(r.homeDir, '.gemini', 'config', 'skills')]
  const geminiLegacySkillsDir = join(r.homeDir, '.gemini', 'skills')
  if (safeExists(geminiLegacySkillsDir)) {
    geminiTargets.push(geminiLegacySkillsDir)
  }
  const geminiMcpPath = join(r.homeDir, '.gemini', 'config', 'mcp_config.json')
  apps.push({
    id: 'gemini',
    label: 'Antigravity / Gemini',
    detected: geminiDetectedBy.length > 0,
    detectedBy: geminiDetectedBy,
    targetDirs: geminiTargets,
    installedSkills: listInstalledSkillsInDirs(geminiTargets, bundledNames),
    mcpConfigPaths: [geminiMcpPath],
    mcpRegistered: hasJsonMcpEntry(geminiMcpPath)
  })

  // 2. Anthropic Claude Desktop & Claude Code
  const claudeChecks: Array<string | null> = [join(r.homeDir, '.claude')]
  if (r.platform === 'win32') {
    if (r.appData) claudeChecks.push(join(r.appData, 'Claude'))
    if (r.localAppData) {
      claudeChecks.push(join(r.localAppData, 'AnthropicClaude'))
      claudeChecks.push(join(r.localAppData, 'Programs', 'Claude'))
      claudeChecks.push(join(r.localAppData, 'Programs', 'claude-desktop'))
      claudeChecks.push(findMatchingChildByPrefix(join(r.localAppData, 'Packages'), 'Claude_'))
    }
    if (r.programFiles) claudeChecks.push(join(r.programFiles, 'Claude'))
  } else if (r.platform === 'darwin') {
    for (const appDir of r.applicationsDirs) {
      claudeChecks.push(join(appDir, 'Claude.app'))
    }
    claudeChecks.push(join(r.homeDir, 'Library', 'Application Support', 'Claude'))
  } else {
    claudeChecks.push(join(r.homeDir, '.config', 'Claude'))
  }
  const claudeDetectedBy = firstExistingPath(claudeChecks)
  const claudeTargets = [join(r.homeDir, '.claude', 'skills')]
  const claudeCodeMcpPath = join(r.homeDir, '.claude.json')
  const claudeDesktopDir = getClaudeDesktopConfigDir(r)
  const claudeMcpPaths = [claudeCodeMcpPath]
  if (claudeDesktopDir && safeExists(claudeDesktopDir)) {
    claudeMcpPaths.push(join(claudeDesktopDir, 'claude_desktop_config.json'))
  }
  apps.push({
    id: 'claude',
    label: 'Claude Desktop & Code',
    detected: claudeDetectedBy.length > 0,
    detectedBy: claudeDetectedBy,
    targetDirs: claudeTargets,
    installedSkills: listInstalledSkillsInDirs(claudeTargets, bundledNames),
    mcpConfigPaths: claudeMcpPaths,
    mcpRegistered: claudeMcpPaths.every((p) => hasJsonMcpEntry(p))
  })

  // 3. OpenAI ChatGPT / Codex Desktop
  const openaiChecks: Array<string | null> = [
    join(r.homeDir, '.codex'),
    join(r.homeDir, '.openai'),
    join(r.homeDir, '.chatgpt')
  ]
  if (r.platform === 'win32') {
    if (r.appData) {
      openaiChecks.push(join(r.appData, 'ChatGPT'))
      openaiChecks.push(join(r.appData, 'Codex'))
    }
    if (r.localAppData) {
      openaiChecks.push(join(r.localAppData, 'ChatGPT'))
      openaiChecks.push(join(r.localAppData, 'Programs', 'ChatGPT'))
      openaiChecks.push(join(r.localAppData, 'Programs', 'Codex'))
      openaiChecks.push(
        findMatchingChildByPrefix(join(r.localAppData, 'Packages'), 'OpenAI.ChatGPT-Desktop')
      )
    }
  } else if (r.platform === 'darwin') {
    for (const appDir of r.applicationsDirs) {
      openaiChecks.push(join(appDir, 'ChatGPT.app'))
      openaiChecks.push(join(appDir, 'Codex.app'))
    }
    openaiChecks.push(join(r.homeDir, 'Library', 'Application Support', 'com.openai.chat'))
    openaiChecks.push(join(r.homeDir, 'Library', 'Application Support', 'ChatGPT'))
    openaiChecks.push(join(r.homeDir, 'Library', 'Application Support', 'Codex'))
  }
  const openaiDetectedBy = firstExistingPath(openaiChecks)
  const openaiTargets = [
    join(r.homeDir, '.codex', 'skills'),
    join(r.homeDir, '.agents', 'skills')
  ]
  if (safeExists(join(r.homeDir, '.chatgpt'))) {
    openaiTargets.push(join(r.homeDir, '.chatgpt', 'skills'))
  }
  const codexMcpPath = join(r.homeDir, '.codex', 'config.toml')
  apps.push({
    id: 'openai',
    label: 'ChatGPT / OpenAI Codex',
    detected: openaiDetectedBy.length > 0,
    detectedBy: openaiDetectedBy,
    targetDirs: openaiTargets,
    installedSkills: listInstalledSkillsInDirs(openaiTargets, bundledNames),
    mcpConfigPaths: [codexMcpPath],
    mcpRegistered: hasCodexTomlMcpEntry(codexMcpPath)
  })

  return apps
}

function copySkillDirClean(srcSkillDir: string, destSkillDir: string): void {
  if (safeExists(destSkillDir)) {
    rmSync(destSkillDir, { recursive: true, force: true })
  }
  cpSync(srcSkillDir, destSkillDir, { recursive: true, force: true })
}

function registerMcpForApp(
  app: DetectedExternalAiApp,
  r: ResolvedEnv,
  mcpUpdatedFiles: string[],
  errors: string[]
): void {
  if (app.id === 'gemini') {
    const geminiMcpPath = join(r.homeDir, '.gemini', 'config', 'mcp_config.json')
    const res = mergeJsonMcpEntry(geminiMcpPath, { url: r.mcpUrl })
    if (res.ok) mcpUpdatedFiles.push(geminiMcpPath)
    else if (res.error) errors.push(res.error)
    return
  }

  if (app.id === 'claude') {
    const claudeCodeMcpPath = join(r.homeDir, '.claude.json')
    const ccRes = mergeJsonMcpEntry(claudeCodeMcpPath, { type: 'http', url: r.mcpUrl })
    if (ccRes.ok) mcpUpdatedFiles.push(claudeCodeMcpPath)
    else if (ccRes.error) errors.push(ccRes.error)

    const claudeDesktopDir = getClaudeDesktopConfigDir(r)
    if (claudeDesktopDir && safeExists(claudeDesktopDir)) {
      const desktopCfgPath = join(claudeDesktopDir, 'claude_desktop_config.json')
      const bridgeScript = join(
        r.homeDir,
        '.claude',
        'skills',
        'vexelboard-canvas',
        'scripts',
        'vexel-mcp-stdio.mjs'
      )
      const cdRes = mergeJsonMcpEntry(desktopCfgPath, {
        command: r.nodeCommand,
        args: [bridgeScript]
      })
      if (cdRes.ok) mcpUpdatedFiles.push(desktopCfgPath)
      else if (cdRes.error) errors.push(cdRes.error)
    }
    return
  }

  if (app.id === 'openai') {
    const codexCfgPath = join(r.homeDir, '.codex', 'config.toml')
    const cxRes = upsertCodexTomlMcpEntry(codexCfgPath, r.mcpUrl)
    if (cxRes.ok) mcpUpdatedFiles.push(codexCfgPath)
    else if (cxRes.error) errors.push(cxRes.error)
  }
}

export function syncGlobalSkillsToDetectedApps(
  opts?: GlobalSkillEnv & { appIds?: ExternalAiAppId[] }
): GlobalSkillSyncResult {
  const r = resolveEnv(opts)
  const errors: string[] = []
  const syncedTargets: Array<{ appId: ExternalAiAppId; targetDir: string; skills: string[] }> = []
  const mcpUpdatedFiles: string[] = []

  const bundledSkills = listBundledSkillNames(r.bundledSkillsDir)
  const detectedApps = detectExternalAiApps(r)
  if (bundledSkills.length === 0) {
    return {
      ok: false,
      bundledSkills: [],
      apps: detectedApps,
      syncedTargets,
      mcpUpdatedFiles,
      errors: [`No bundled SKILL.md folders found in ${r.bundledSkillsDir}`]
    }
  }

  const filterSet = opts?.appIds && opts.appIds.length > 0 ? new Set(opts.appIds) : null

  for (const app of detectedApps) {
    const shouldSync = filterSet ? filterSet.has(app.id) : app.detected
    if (!shouldSync) continue

    for (const targetDir of app.targetDirs) {
      try {
        mkdirSync(targetDir, { recursive: true })
        const copied: string[] = []
        for (const skillName of bundledSkills) {
          const srcDir = join(r.bundledSkillsDir, skillName)
          const destDir = join(targetDir, skillName)
          copySkillDirClean(srcDir, destDir)
          copied.push(skillName)
        }
        syncedTargets.push({ appId: app.id, targetDir, skills: copied })
      } catch (err) {
        errors.push(
          `Failed syncing ${app.label} (${targetDir}): ${err instanceof Error ? err.message : String(err)}`
        )
      }
    }

    registerMcpForApp(app, r, mcpUpdatedFiles, errors)
  }

  return {
    ok: errors.length === 0,
    bundledSkills,
    apps: detectExternalAiApps(r),
    syncedTargets,
    mcpUpdatedFiles,
    errors
  }
}

export function uninstallGlobalSkills(opts?: {
  platform?: NodeJS.Platform
  homeDir?: string
  appData?: string
  bundledSkillsDir?: string
  skillNames?: string[]
}): { removedPaths: string[]; removedMcpConfigs: string[]; errors: string[] } {
  const platform = opts?.platform ?? process.platform
  const homeDir = opts?.homeDir ?? homedir()
  const bundledDir = resolveBundledSkillsDir({ bundledSkillsDir: opts?.bundledSkillsDir })
  const discovered = listBundledSkillNames(bundledDir)
  const names = Array.from(
    new Set([...(opts?.skillNames ?? []), ...discovered, ...FALLBACK_BUNDLED_SKILL_NAMES])
  )
  const removedPaths: string[] = []
  const removedMcpConfigs: string[] = []
  const errors: string[] = []

  for (const targetDir of getAllKnownGlobalSkillTargetDirs(homeDir)) {
    if (!safeExists(targetDir)) continue
    for (const name of names) {
      const skillPath = join(targetDir, name)
      if (!safeExists(skillPath)) continue
      try {
        rmSync(skillPath, { recursive: true, force: true })
        removedPaths.push(skillPath)
      } catch (err) {
        errors.push(
          `Failed removing ${skillPath}: ${err instanceof Error ? err.message : String(err)}`
        )
      }
    }
  }

  const mcpTargets = getAllKnownMcpConfigPaths({ homeDir, platform, appData: opts?.appData })
  for (const jsonPath of mcpTargets.jsonPaths) {
    const res = removeJsonMcpEntry(jsonPath)
    if (res.removed) removedMcpConfigs.push(jsonPath)
    if (!res.ok && res.error) errors.push(res.error)
  }
  const tomlRes = removeCodexTomlMcpEntry(mcpTargets.codexTomlPath)
  if (tomlRes.removed) removedMcpConfigs.push(mcpTargets.codexTomlPath)
  if (!tomlRes.ok && tomlRes.error) errors.push(tomlRes.error)

  return { removedPaths, removedMcpConfigs, errors }
}
