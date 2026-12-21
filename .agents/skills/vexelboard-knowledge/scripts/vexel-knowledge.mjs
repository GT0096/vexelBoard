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
  return (process.env.VEXELBOARD_BRIDGE_URL || 'http://127.0.0.1:45789').replace(/\/+$/, '')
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
      `Could not reach Vexelboard companion bridge at ${baseUrl} (${msg}). Make sure Vexelboard is open and run this CLI with loopback HTTP access allowed (outside restrictive sandboxes). Do NOT inspect Vexelboard source code as a workaround.`,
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

async function main() {
  const baseUrl = resolveBridgeUrl()
  const { command, positional, flags } = parseArgs(process.argv.slice(2))

  let result
  switch (command) {
    case 'status':
      result = await request(baseUrl, '/api/status')
      break
    case 'search-knowledge': {
      const query = flags.query || positional.join(' ')
      if (!query) throw new Error('Usage: search-knowledge "<query>" [--limit N]')
      const rawLimit = flags.limit !== undefined ? Number(flags.limit) : 6
      const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.round(rawLimit) : 6
      result = await request(baseUrl, '/api/knowledge/search', {
        method: 'POST',
        body: JSON.stringify({ query, limit })
      })
      break
    }
    case 'projects':
      result = await request(baseUrl, '/api/projects')
      break
    case 'board':
      result = await request(baseUrl, '/api/board')
      break
    case 'skills':
      result = await request(baseUrl, '/api/skills')
      break
    default:
      throw new Error(
        `Unknown command "${command}". Supported: status, search-knowledge, projects, board, skills`
      )
  }

  console.log(JSON.stringify(result, null, 2))
}

main().catch((err) => {
  console.error(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }))
  process.exit(1)
})
