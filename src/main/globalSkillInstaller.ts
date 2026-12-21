import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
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
}

interface ResolvedEnv {
  platform: NodeJS.Platform
  homeDir: string
  localAppData: string
  appData: string
  programFiles: string
  applicationsDirs: string[]
  bundledSkillsDir: string
}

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
  return {
    platform,
    homeDir,
    localAppData,
    appData,
    programFiles,
    applicationsDirs,
    bundledSkillsDir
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
  apps.push({
    id: 'gemini',
    label: 'Antigravity / Gemini',
    detected: geminiDetectedBy.length > 0,
    detectedBy: geminiDetectedBy,
    targetDirs: geminiTargets,
    installedSkills: listInstalledSkillsInDirs(geminiTargets, bundledNames)
  })

  // 2. Anthropic Claude Desktop & Claude Code
  const claudeChecks: Array<string | null> = [join(r.homeDir, '.claude')]
  if (r.platform === 'win32') {
    if (r.appData) claudeChecks.push(join(r.appData, 'Claude'))
    if (r.localAppData) {
      claudeChecks.push(join(r.localAppData, 'AnthropicClaude'))
      claudeChecks.push(join(r.localAppData, 'Programs', 'Claude'))
      claudeChecks.push(join(r.localAppData, 'Programs', 'claude-desktop'))
      claudeChecks.push(
        findMatchingChildByPrefix(join(r.localAppData, 'Packages'), 'Claude_')
      )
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
  apps.push({
    id: 'claude',
    label: 'Claude Desktop & Code',
    detected: claudeDetectedBy.length > 0,
    detectedBy: claudeDetectedBy,
    targetDirs: claudeTargets,
    installedSkills: listInstalledSkillsInDirs(claudeTargets, bundledNames)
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
  apps.push({
    id: 'openai',
    label: 'ChatGPT / OpenAI Codex',
    detected: openaiDetectedBy.length > 0,
    detectedBy: openaiDetectedBy,
    targetDirs: openaiTargets,
    installedSkills: listInstalledSkillsInDirs(openaiTargets, bundledNames)
  })

  return apps
}

function copySkillDirClean(srcSkillDir: string, destSkillDir: string): void {
  if (safeExists(destSkillDir)) {
    rmSync(destSkillDir, { recursive: true, force: true })
  }
  cpSync(srcSkillDir, destSkillDir, { recursive: true, force: true })
}

export function syncGlobalSkillsToDetectedApps(
  opts?: GlobalSkillEnv & { appIds?: ExternalAiAppId[] }
): GlobalSkillSyncResult {
  const r = resolveEnv(opts)
  const errors: string[] = []
  const syncedTargets: Array<{ appId: ExternalAiAppId; targetDir: string; skills: string[] }> = []

  const bundledSkills = listBundledSkillNames(r.bundledSkillsDir)
  const detectedApps = detectExternalAiApps(r)
  if (bundledSkills.length === 0) {
    return {
      ok: false,
      bundledSkills: [],
      apps: detectedApps,
      syncedTargets,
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
  }

  return {
    ok: errors.length === 0,
    bundledSkills,
    apps: detectExternalAiApps(r),
    syncedTargets,
    errors
  }
}

export function uninstallGlobalSkills(opts?: {
  homeDir?: string
  bundledSkillsDir?: string
  skillNames?: string[]
}): { removedPaths: string[]; errors: string[] } {
  const homeDir = opts?.homeDir ?? homedir()
  const bundledDir = resolveBundledSkillsDir({ bundledSkillsDir: opts?.bundledSkillsDir })
  const discovered = listBundledSkillNames(bundledDir)
  const names = Array.from(
    new Set([...(opts?.skillNames ?? []), ...discovered, ...FALLBACK_BUNDLED_SKILL_NAMES])
  )
  const removedPaths: string[] = []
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

  return { removedPaths, errors }
}
