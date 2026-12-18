import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { discoverNativeMcpServers, parseCodexTomlMcpServers } from './mcp-discovery'

describe('mcp-discovery', () => {
  it('parses Codex TOML mcp_servers sections and skips disabled servers', () => {
    const toml = `
[mcp_servers.playwright]
command = "npx"
args = ["-y", "@playwright/mcp@latest"]

[mcp_servers.remote_api]
url = "https://mcp.example.com/sse"

[mcp_servers.disabled_srv]
command = "node"
enabled = false
`
    const servers = parseCodexTomlMcpServers(toml, '/tmp/config.toml')
    expect(servers).toHaveLength(2)
    expect(servers.find((s) => s.name === 'playwright')).toMatchObject({
      transport: 'stdio',
      command: 'npx',
      args: ['-y', '@playwright/mcp@latest'],
      source: 'codex'
    })
    expect(servers.find((s) => s.name === 'remote_api')).toMatchObject({
      transport: 'http',
      url: 'https://mcp.example.com/sse',
      source: 'codex'
    })
  })

  it('discovers native MCP servers from Antigravity, Claude, Codex, and project .mcp.json', () => {
    const root = mkdtempSync(join(tmpdir(), 'cotm-mcp-disc-'))
    const fakeHome = join(root, 'home')
    const fakeProject = join(root, 'project')
    try {
      mkdirSync(join(fakeHome, '.gemini', 'antigravity'), { recursive: true })
      mkdirSync(join(fakeHome, '.codex'), { recursive: true })
      mkdirSync(fakeProject, { recursive: true })

      writeFileSync(
        join(fakeHome, '.gemini', 'antigravity', 'mcp_config.json'),
        JSON.stringify({
          mcpServers: {
            context7: { url: 'https://mcp.context7.com/mcp' }
          }
        }),
        'utf-8'
      )

      writeFileSync(
        join(fakeHome, '.claude.json'),
        JSON.stringify({
          mcpServers: {
            linear: { command: 'npx', args: ['-y', '@linear/mcp'] }
          }
        }),
        'utf-8'
      )

      writeFileSync(
        join(fakeProject, '.mcp.json'),
        JSON.stringify({
          mcpServers: {
            local_db: { command: 'node', args: ['db-mcp.js'] }
          }
        }),
        'utf-8'
      )

      const found = discoverNativeMcpServers(fakeProject, fakeHome)
      expect(found.map((s) => `${s.source}:${s.name}`).sort()).toEqual([
        'antigravity:context7',
        'claude:linear',
        'project:local_db'
      ])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
