import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { AntigravityAdapter } from './antigravity-adapter'
import type { NormalizedChatEvent } from './types'

describe('AntigravityAdapter session/load replay suppression', () => {
  const tempDirs: string[] = []

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('ignores historical tool_call and agent_message_chunk notifications replayed during session/load', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cotm-acp-replay-'))
    tempDirs.push(dir)

    const image = join(dir, 'input.png')
    writeFileSync(image, 'sample')
    const fakeAgy = join(dir, 'fake-agy.mjs')
    writeFileSync(
      fakeAgy,
      `#!${process.execPath}
import readline from 'node:readline'

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity })
const send = (obj) => process.stdout.write(JSON.stringify(obj) + '\\n')

rl.on('line', (line) => {
  if (!line.trim()) return
  const msg = JSON.parse(line)

  if (msg.method === 'initialize') {
    send({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: 1, agentCapabilities: { promptCapabilities: { image: true } } } })
    return
  }

  if (msg.method === 'session/load') {
    // Replay prior turn tool calls & assistant message WITHOUT _meta.isReplay
    send({
      jsonrpc: '2.0',
      method: 'session/update',
      params: {
        sessionId: msg.params.sessionId,
        update: {
          sessionUpdate: 'tool_call',
          toolCallId: 'old-tool-1',
          title: 'Old historical tool'
        }
      }
    })
    send({
      jsonrpc: '2.0',
      method: 'session/update',
      params: {
        sessionId: msg.params.sessionId,
        update: {
          sessionUpdate: 'agent_message_chunk',
          content: { type: 'text', text: 'OLD VERDICT THAT MUST NOT REPLAY' }
        }
      }
    })
    send({ jsonrpc: '2.0', id: msg.id, result: { sessionId: msg.params.sessionId } })
    return
  }

  if (msg.method === 'session/prompt') {
    const image = msg.params.prompt[1]
    if (image?.type !== 'image' || image.mimeType !== 'image/png' || image.data !== 'c2FtcGxl') {
      send({ jsonrpc: '2.0', id: msg.id, error: { code: -1, message: 'Missing image' } })
      return
    }
    send({ jsonrpc: '2.0', method: 'session/update', params: {
      sessionId: msg.params.sessionId,
      update: { sessionUpdate: 'usage_update', used: 80, cost: { currency: 'USD', amount: 0.4 } }
    } })
    send({
      jsonrpc: '2.0',
      method: 'session/update',
      params: {
        sessionId: msg.params.sessionId,
        update: {
          sessionUpdate: 'agent_message_chunk',
          content: { type: 'text', text: 'Fresh fix reply' }
        }
      }
    })
    send({ jsonrpc: '2.0', id: msg.id, result: { stopReason: 'end_turn' } })
  }
})
`,
      'utf-8'
    )
    chmodSync(fakeAgy, 0o755)

    const adapter = new AntigravityAdapter()
    const events: NormalizedChatEvent[] = []

    try {
      await adapter.sendPrompt(
        'Please fix those issues',
        {
          cwd: dir,
          attachmentPaths: [image],
          executablePath: fakeAgy,
          env: process.env as Record<string, string>,
          permissionMode: 'auto',
          nativeSessionId: 'existing-session-123'
        },
        {
          onEvent: (ev) => events.push(ev),
          onPermissionRequest: async () => ({ optionId: 'allow_once', kind: 'allow_once' })
        }
      )
    } finally {
      await adapter.dispose()
    }

    const deltas = events
      .filter((e): e is Extract<NormalizedChatEvent, { type: 'message.delta' }> => e.type === 'message.delta')
      .map((e) => e.text)
      .join('')
    const toolEvents = events.filter((e) => e.type === 'tool.started' || e.type === 'tool.updated')

    expect(deltas).toBe('Fresh fix reply')
    expect(events).toContainEqual({ type: 'session.usage', contextTokens: 80, costUsd: 0.4 })
    expect(toolEvents).toHaveLength(0)
  })
})

it('separates MCP permission requests from generic execute calls',async()=>{
 const {acpPermissionToolName}=await import('./antigravity-adapter')
 const call={kind:'execute',rawInput:{ServerName:'cotm',ToolName:'projects_list'}}
 expect(acpPermissionToolName(call,'MCP Tool projects_list')).toBe('mcp__cotm__projects_list')
 expect(acpPermissionToolName({kind:'execute'},'MCP Tool projects_list')).toBe('execute')
 expect(acpPermissionToolName({kind:'execute'},'mcp__cotm__projects_list')).toBe('execute')
 expect(acpPermissionToolName({},'mcp__cotm__projects_list')).toBe('unverified')
})
