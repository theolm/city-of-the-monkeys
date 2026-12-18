import { describe, expect, it } from 'vitest'
import { JsonRpcStdioClient } from './json-rpc-stdio'

const MOCK_SERVER_SCRIPT = `
const readline = require('readline');
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  const msg = JSON.parse(line);
  if (msg.method === 'ping') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { pong: msg.params } }) + '\\n');
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', method: 'notify/hello', params: { ok: true } }) + '\\n');
  } else if (msg.method === 'trigger_approval') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: 'srv-1', method: 'session/request_permission', params: { tool: 'bash' } }) + '\\n');
  } else if (msg.id === 'srv-1') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', method: 'approval/result', params: msg.result }) + '\\n');
  }
});
`

describe('JsonRpcStdioClient', () => {
  it('handles requests, notifications, and incoming server requests', async () => {
    const notifications: Array<{ method: string; params: unknown }> = []
    let resolveApprovalNotification: ((params: unknown) => void) | null = null
    const approvalResultPromise = new Promise<unknown>((resolve) => {
      resolveApprovalNotification = resolve
    })

    const client = new JsonRpcStdioClient(
      process.execPath,
      ['-e', MOCK_SERVER_SCRIPT],
      { cwd: process.cwd(), env: { ...process.env } as Record<string, string> },
      {
        onNotification: (method, params) => {
          notifications.push({ method, params })
          if (method === 'approval/result') {
            resolveApprovalNotification?.(params)
          }
        },
        onRequest: async (method, params) => {
          if (method === 'session/request_permission') {
            return { approved: true, received: params }
          }
          throw new Error(`Unexpected method ${method}`)
        }
      }
    )

    try {
      const res = await client.request<{ pong: string }>('ping', 'hello', 5_000)
      expect(res.pong).toBe('hello')

      client.notify('trigger_approval')
      const approvalResult = await approvalResultPromise
      expect(approvalResult).toEqual({ approved: true, received: { tool: 'bash' } })
      expect(notifications.some((n) => n.method === 'notify/hello')).toBe(true)
    } finally {
      await client.dispose()
    }
  })
})
