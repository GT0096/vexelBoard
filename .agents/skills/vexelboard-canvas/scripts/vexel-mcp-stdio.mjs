#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import readline from 'node:readline'

function resolveMcpUrl() {
  const bridgeFile = join(homedir(), '.vexelboard-bridge.json')
  if (existsSync(bridgeFile)) {
    try {
      const data = JSON.parse(readFileSync(bridgeFile, 'utf8'))
      if (data?.mcpUrl && typeof data.mcpUrl === 'string') {
        return data.mcpUrl.trim()
      }
      if (data?.baseUrl && typeof data.baseUrl === 'string') {
        return `${data.baseUrl.replace(/\/+$/, '')}/mcp`
      }
    } catch {
      // fallback to env/default
    }
  }
  return (process.env.VEXELBOARD_MCP_URL || 'http://127.0.0.1:45789/mcp').trim()
}

function writeMessage(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`)
}

async function forwardMessage(line) {
  const trimmed = line.trim()
  if (!trimmed) return

  let msg
  try {
    msg = JSON.parse(trimmed)
  } catch {
    writeMessage({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32700, message: 'Parse error' }
    })
    return
  }

  const hasId = msg && typeof msg === 'object' && msg.id !== undefined && msg.id !== null
  const mcpUrl = resolveMcpUrl()

  try {
    const res = await fetch(mcpUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: trimmed
    })

    if (res.status === 202) {
      return
    }

    const text = (await res.text()).trim()
    if (!text) {
      return
    }

    if (!res.ok) {
      if (hasId) {
        writeMessage({
          jsonrpc: '2.0',
          id: msg.id,
          error: { code: -32000, message: `Vexelboard MCP HTTP ${res.status}: ${text}` }
        })
      }
      return
    }

    const parsed = JSON.parse(text)
    writeMessage(parsed)
  } catch (err) {
    if (hasId) {
      const detail = err instanceof Error ? err.message : String(err)
      writeMessage({
        jsonrpc: '2.0',
        id: msg.id,
        error: {
          code: -32000,
          message: `Vexelboard is not running (${mcpUrl}: ${detail}). Open Vexelboard and retry.`
        }
      })
    }
  }
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity
})

// Serialize requests while allowing stdin to drain cleanly before exit
let chain = Promise.resolve()
rl.on('line', (line) => {
  chain = chain.then(() => forwardMessage(line)).catch(() => {})
})
rl.on('close', () => {
  void chain.finally(() => {
    process.exit(0)
  })
})
