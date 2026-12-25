import { it, expect, vi } from 'vitest'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { startKingServer } from '../mcp/king-server'
import { scopedCommands } from '../commands/scoped-commands'
import { ApplicationCommands } from '../commands/application'
import { LocalStore } from '../storage/store'
import { SessionManager } from '../harnesses/session-manager'
import { WorkflowRunner } from '../workflows/workflow-runner'
import { JsonRpcStdioClient } from '../harnesses/json-rpc-stdio'
import { formatAcpMcpServers } from '../harnesses/antigravity-adapter'
import { discoverHarnesses, resolveShellEnv } from '../harnesses/cli-discovery'
import { kingProfile } from './isolation'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

it.runIf(process.env.COTM_TEST_AGY === '1')(
  'connects a local authenticated ACP session to the private MCP endpoint without a model prompt',
  async () => {
    const root = mkdtempSync(join(tmpdir(), 'cotm-acp-test-'))
    const store = new LocalStore(root)
    const runner = new WorkflowRunner(store, new SessionManager(store, () => {}), () => {})
    const turn = new AbortController()
    const commands = scopedCommands(new ApplicationCommands(store, runner), [], [], turn.signal)
    const bridge = await startKingServer(commands, turn.signal)
    const sent = vi.spyOn(StreamableHTTPServerTransport.prototype, 'send')
    let rpc: JsonRpcStdioClient | undefined
    try {
      const binary = (await discoverHarnesses()).find(
        (h) => h.id === 'antigravity'
      )!.executablePath!
      const env = await resolveShellEnv()
      rpc = new JsonRpcStdioClient(
        '/usr/bin/sandbox-exec',
        [
          '-p',
          kingProfile(binary, root, [], false),
          binary,
          'acp',
          '--stdio',
          '--sandbox',
          '--include-default-customizations=false'
        ],
        { cwd: root, env }
      )
      await rpc.request('initialize', { protocolVersion: 1, clientCapabilities: {} })
      await rpc.request('session/new', {
        cwd: root,
        mcpServers: formatAcpMcpServers([bridge.config])
      })
      await vi.waitFor(
        () => {
          const replies = sent.mock.calls.map(([message]) => message)
          expect(replies).toContainEqual(
            expect.objectContaining({
              result: expect.objectContaining({
                tools: expect.arrayContaining([
                  expect.objectContaining({ name: 'workflows_propose' })
                ])
              })
            })
          )
        },
        { timeout: 5000 }
      )
    } finally {
      sent.mockRestore()
      turn.abort()
      await rpc?.dispose()
      rmSync(root, { recursive: true, force: true })
    }
  },
  20000
)
