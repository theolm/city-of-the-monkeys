import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { DiscoveredMcpServer, McpServerSource } from '../../shared/types'

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined
}

function toStringRecord(value: unknown): Record<string, string> | undefined {
  const rec = asRecord(value)
  if (!rec) return undefined
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(rec)) {
    if (typeof v === 'string') out[k] = v
  }
  return Object.keys(out).length > 0 ? out : undefined
}

function parseJsonMcpFile(
  filePath: string,
  source: McpServerSource
): DiscoveredMcpServer[] {
  if (!existsSync(filePath)) return []
  try {
    const raw = readFileSync(filePath, 'utf-8')
    const parsed = asRecord(JSON.parse(raw))
    const mcpServers = asRecord(parsed?.mcpServers)
    if (!mcpServers) return []

    const results: DiscoveredMcpServer[] = []
    for (const [name, entryRaw] of Object.entries(mcpServers)) {
      const entry = asRecord(entryRaw)
      if (!entry || !name.trim()) continue
      if (entry.disabled === true || entry.enabled === false) continue

      const url =
        typeof entry.url === 'string'
          ? entry.url
          : typeof entry.serverUrl === 'string'
            ? entry.serverUrl
            : undefined
      const command = typeof entry.command === 'string' ? entry.command : undefined

      if (url) {
        results.push({
          name: name.trim(),
          transport: 'http',
          url,
          headers: toStringRecord(entry.headers),
          source,
          configPath: filePath
        })
      } else if (command) {
        const args = Array.isArray(entry.args)
          ? entry.args.filter((a): a is string => typeof a === 'string')
          : []
        results.push({
          name: name.trim(),
          transport: 'stdio',
          command,
          args,
          env: toStringRecord(entry.env),
          source,
          configPath: filePath
        })
      }
    }
    return results
  } catch {
    return []
  }
}

/**
 * Lightweight parser for Codex `[mcp_servers.<name>]` sections in `~/.codex/config.toml`.
 */
export function parseCodexTomlMcpServers(
  rawToml: string,
  filePath: string
): DiscoveredMcpServer[] {
  const sections = new Map<string, Record<string, string>>()
  let currentServer: string | null = null

  for (const rawLine of rawToml.split('\n')) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue

    const sectionMatch = /^\[mcp_servers\.([^\].]+)\]$/.exec(line)
    if (sectionMatch) {
      currentServer = sectionMatch[1].replace(/^["']|["']$/g, '').trim()
      if (!sections.has(currentServer)) sections.set(currentServer, {})
      continue
    }

    if (line.startsWith('[')) {
      currentServer = null
      continue
    }

    if (!currentServer) continue
    const eqIdx = line.indexOf('=')
    if (eqIdx <= 0) continue
    const key = line.slice(0, eqIdx).trim()
    const val = line.slice(eqIdx + 1).trim()
    sections.get(currentServer)![key] = val
  }

  const results: DiscoveredMcpServer[] = []
  for (const [name, fields] of sections.entries()) {
    if (fields.enabled === 'false') continue
    const unquote = (s: string | undefined): string | undefined =>
      s ? s.replace(/^["']|["']$/g, '').trim() : undefined

    const url = unquote(fields.url)
    const command = unquote(fields.command)

    if (url) {
      results.push({
        name,
        transport: 'http',
        url,
        source: 'codex',
        configPath: filePath
      })
    } else if (command) {
      let args: string[] = []
      if (fields.args?.startsWith('[')) {
        try {
          const parsed = JSON.parse(fields.args)
          if (Array.isArray(parsed)) {
            args = parsed.filter((a): a is string => typeof a === 'string')
          }
        } catch {
          // ignore malformed args array
        }
      }
      results.push({
        name,
        transport: 'stdio',
        command,
        args,
        source: 'codex',
        configPath: filePath
      })
    }
  }

  return results
}

export function discoverNativeMcpServers(
  projectPath?: string,
  homeDirOverride?: string
): DiscoveredMcpServer[] {
  const home = homeDirOverride ?? homedir()
  const results: DiscoveredMcpServer[] = []

  // Antigravity
  results.push(
    ...parseJsonMcpFile(join(home, '.gemini', 'antigravity', 'mcp_config.json'), 'antigravity'),
    ...parseJsonMcpFile(join(home, '.gemini', 'settings.json'), 'antigravity')
  )

  // Claude Code
  results.push(
    ...parseJsonMcpFile(join(home, '.claude.json'), 'claude'),
    ...parseJsonMcpFile(join(home, '.claude', 'settings.json'), 'claude')
  )

  // Codex
  const codexToml = join(home, '.codex', 'config.toml')
  if (existsSync(codexToml)) {
    try {
      const raw = readFileSync(codexToml, 'utf-8')
      results.push(...parseCodexTomlMcpServers(raw, codexToml))
    } catch {
      // ignore unreadable toml
    }
  }

  // Project-level .mcp.json
  if (projectPath) {
    results.push(...parseJsonMcpFile(join(projectPath, '.mcp.json'), 'project'))
  }

  // Deduplicate by (source, name)
  const dedup = new Map<string, DiscoveredMcpServer>()
  for (const item of results) {
    const key = `${item.source}:${item.name}`
    if (!dedup.has(key)) dedup.set(key, item)
  }

  return [...dedup.values()].sort((a, b) => a.name.localeCompare(b.name))
}
