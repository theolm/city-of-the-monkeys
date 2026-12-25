import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import type { McpServerConfig } from '../../shared/types'
import type { ScopedCommands } from '../commands/scoped-commands'

// Stateless MCP requests share only this turn's scoped command registry.
export async function startKingServer(commands: ScopedCommands, signal: AbortSignal) {
  signal.throwIfAborted()
  const token = randomBytes(32).toString('hex')
  const tools = commands.list().map((c) => ({ ...c, wireName: c.name.replace('.', '_') }))
  let host = ''
  const listener = createServer(async (req, res) => {
    if (
      signal.aborted ||
      req.headers.host !== host ||
      req.headers.origin !== undefined ||
      req.url !== '/mcp' ||
      req.headers.authorization !== 'Bearer ' + token
    ) {
      res.writeHead(403).end()
      return
    }
    if (req.method !== 'POST') {
      res.writeHead(405, { Allow: 'POST' }).end()
      return
    }
    const server = new McpServer({ name: 'cotm', version: '1.0.0' })
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true
    })
    res.once('close', () => {
      void server.close().catch(() => {})
    })
    try {
      for (const { name, description, input, effect, wireName } of tools) {
        server.registerTool(
          wireName,
          {
            description,
            inputSchema: input,
            annotations: {
              readOnlyHint: effect === 'read',
              destructiveHint: false,
              openWorldHint: false
            }
          },
          async (args: unknown) => {
            signal.throwIfAborted()
            const result = await commands.invoke(name, args)
            return { content: [{ type: 'text' as const, text: JSON.stringify(result) }] }
          }
        )
      }
      await server.connect(transport)
      await transport.handleRequest(req, res)
    } catch {
      if (!res.headersSent) res.writeHead(500)
      res.end()
    }
  })
  listener.requestTimeout = 15000
  listener.headersTimeout = 10000
  listener.listen(0, '127.0.0.1')
  await once(listener, 'listening')
  let closed = false
  const close = () => {
    if (closed) return
    closed = true
    signal.removeEventListener('abort', close)
    listener.close()
    listener.closeAllConnections()
  }
  signal.addEventListener('abort', close, { once: true })
  if (signal.aborted) {
    close()
    signal.throwIfAborted()
  }
  const address = listener.address()
  if (!address || typeof address === 'string') {
    close()
    throw Error('King MCP server unavailable.')
  }
  host = '127.0.0.1:' + address.port
  const config: McpServerConfig = {
    id: 'cotm',
    name: 'cotm',
    enabled: true,
    transport: 'http',
    url: 'http://' + host + '/mcp',
    headers: { Authorization: 'Bearer ' + token }
  }
  return { config, close, toolNames: tools.map((t) => t.wireName) }
}
