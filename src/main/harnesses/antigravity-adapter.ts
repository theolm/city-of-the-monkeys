import { JsonRpcStdioClient } from './json-rpc-stdio'
import type {
  AgentHarnessAdapter,
  HarnessSessionConfig,
  HarnessTurnCallbacks
} from './types'
import type { PermissionOption, ToolCallStatus } from '../../shared/types'

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : undefined
}

function stringifyPreview(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

function mapAcpToolStatus(raw: unknown): ToolCallStatus {
  if (raw === 'completed') return 'completed'
  if (raw === 'failed' || raw === 'error' || raw === 'cancelled') return 'failed'
  return 'running'
}

function extractAcpContentText(content: unknown): string | undefined {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    const parts: string[] = []
    for (const item of content) {
      const rec = asRecord(item)
      if (!rec) continue
      if (typeof rec.text === 'string') {
        parts.push(rec.text)
      } else if (rec.type === 'content' && asRecord(rec.content)?.text) {
        parts.push(String(asRecord(rec.content)?.text))
      }
    }
    return parts.length > 0 ? parts.join('\n') : undefined
  }
  const rec = asRecord(content)
  if (rec && typeof rec.text === 'string') return rec.text
  return undefined
}

export class AntigravityAdapter implements AgentHarnessAdapter {
  readonly id = 'antigravity' as const
  private client: JsonRpcStdioClient | null = null
  private activeCwd: string | null = null
  private activePermissionMode: 'ask' | 'auto' | null = null
  private acpSessionId: string | null = null
  private activeCallbacks: HarnessTurnCallbacks | null = null
  private sessionAllowedTools = new Set<string>()

  async sendPrompt(
    prompt: string,
    config: HarnessSessionConfig,
    callbacks: HarnessTurnCallbacks
  ): Promise<void> {
    this.activeCallbacks = callbacks

    try {
      await this.ensureSession(config, callbacks)

      if (!this.client || !this.acpSessionId) {
        throw new Error('Antigravity ACP session could not be established')
      }

      const result = await this.client.request<Record<string, unknown>>(
        'session/prompt',
        {
          sessionId: this.acpSessionId,
          prompt: [{ type: 'text', text: prompt }]
        },
        0
      )

      const stopReason = typeof result?.stopReason === 'string' ? result.stopReason : undefined
      callbacks.onEvent({ type: 'turn.completed', stopReason })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      callbacks.onEvent({ type: 'turn.error', message })
    } finally {
      this.activeCallbacks = null
    }
  }

  async cancel(): Promise<void> {
    if (this.client && !this.client.isClosed && this.acpSessionId) {
      this.client.notify('session/cancel', { sessionId: this.acpSessionId })
    }
  }

  async dispose(): Promise<void> {
    const existing = this.client
    this.client = null
    this.acpSessionId = null
    this.activeCwd = null
    this.activePermissionMode = null
    this.sessionAllowedTools.clear()
    if (existing) {
      await existing.dispose()
    }
  }

  private async ensureSession(
    config: HarnessSessionConfig,
    callbacks: HarnessTurnCallbacks
  ): Promise<void> {
    const needsRestart =
      !this.client ||
      this.client.isClosed ||
      this.activeCwd !== config.cwd ||
      this.activePermissionMode !== config.permissionMode

    if (needsRestart) {
      await this.dispose()

      const args = ['acp', '--stdio']
      if (config.permissionMode === 'auto') {
        args.push('--dangerously-skip-permissions')
      }

      this.client = new JsonRpcStdioClient(
        config.executablePath,
        args,
        { cwd: config.cwd, env: config.env },
        {
          onNotification: (method, params) => this.handleNotification(method, params),
          onRequest: (method, params) => this.handleIncomingRequest(method, params, config.permissionMode),
          onExit: () => {
            this.acpSessionId = null
          }
        }
      )

      this.activeCwd = config.cwd
      this.activePermissionMode = config.permissionMode

      await this.client.request(
        'initialize',
        {
          protocolVersion: 1,
          clientInfo: {
            name: 'city-of-the-monkeys',
            title: 'City of the Monkeys',
            version: '0.1.0'
          },
          clientCapabilities: {}
        },
        30_000
      )
    }

    if (!this.acpSessionId && this.client) {
      let model: string | undefined

      if (config.nativeSessionId) {
        try {
          const loaded = await this.client.request<Record<string, unknown>>(
            'session/load',
            {
              sessionId: config.nativeSessionId,
              cwd: config.cwd,
              mcpServers: []
            },
            30_000
          )
          this.acpSessionId = config.nativeSessionId
          model = extractCurrentModel(loaded)
        } catch {
          // Fall through to creating a fresh ACP session
        }
      }

      if (!this.acpSessionId) {
        const created = await this.client.request<Record<string, unknown>>(
          'session/new',
          {
            cwd: config.cwd,
            mcpServers: []
          },
          30_000
        )
        const sessionId = typeof created?.sessionId === 'string' ? created.sessionId : undefined
        if (!sessionId) {
          throw new Error('Antigravity ACP did not return a sessionId')
        }
        this.acpSessionId = sessionId
        model = extractCurrentModel(created)
      }

      callbacks.onEvent({
        type: 'session.ready',
        nativeSessionId: this.acpSessionId,
        model
      })
    }
  }

  private handleNotification(method: string, params: unknown): void {
    if (method !== 'session/update') return
    const callbacks = this.activeCallbacks
    if (!callbacks) return

    const envelope = asRecord(params)
    const meta = asRecord(envelope?._meta)
    if (meta?.isReplay === true) return

    const update = asRecord(envelope?.update)
    if (!update) return

    const kind = update.sessionUpdate
    if (kind === 'agent_message_chunk') {
      const text = extractAcpContentText(update.content)
      if (text) {
        callbacks.onEvent({ type: 'message.delta', text })
      }
      return
    }

    if (kind === 'agent_thought_chunk') {
      const text = extractAcpContentText(update.content)
      if (text) {
        callbacks.onEvent({ type: 'thinking.delta', text })
      }
      return
    }

    if (kind === 'tool_call') {
      const toolCallId = typeof update.toolCallId === 'string' ? update.toolCallId : undefined
      if (!toolCallId) return
      const title =
        typeof update.title === 'string' && update.title.trim()
          ? update.title
          : typeof update.kind === 'string'
            ? update.kind
            : 'Tool call'
      callbacks.onEvent({
        type: 'tool.started',
        toolCallId,
        title,
        kind: typeof update.kind === 'string' ? update.kind : undefined,
        input: stringifyPreview(update.rawInput)
      })
      return
    }

    if (kind === 'tool_call_update') {
      const toolCallId = typeof update.toolCallId === 'string' ? update.toolCallId : undefined
      if (!toolCallId) return
      const output =
        extractAcpContentText(update.content) ?? stringifyPreview(update.rawOutput)
      callbacks.onEvent({
        type: 'tool.updated',
        toolCallId,
        title: typeof update.title === 'string' ? update.title : undefined,
        status: mapAcpToolStatus(update.status),
        output
      })
    }
  }

  private async handleIncomingRequest(
    method: string,
    params: unknown,
    permissionMode: 'ask' | 'auto'
  ): Promise<unknown> {
    if (method !== 'session/request_permission') {
      throw new Error(`Unsupported ACP client request: ${method}`)
    }

    const req = asRecord(params) ?? {}
    const toolCall = asRecord(req.toolCall)
    const rawOptions = Array.isArray(req.options) ? req.options : []

    const options: PermissionOption[] = rawOptions
      .map((item) => {
        const rec = asRecord(item)
        if (!rec || typeof rec.optionId !== 'string') return null
        const rawKind = typeof rec.kind === 'string' ? rec.kind : ''
        const kind: PermissionOption['kind'] = rawKind.includes('always')
          ? 'allow_session'
          : rawKind.includes('reject') || rawKind.includes('deny')
            ? 'deny'
            : 'allow_once'
        return {
          id: rec.optionId,
          label: typeof rec.name === 'string' ? rec.name : rec.optionId,
          kind
        }
      })
      .filter((o): o is PermissionOption => o !== null)

    const fallbackOptions: PermissionOption[] =
      options.length > 0
        ? options
        : [
            { id: 'allow_once', label: 'Aprovar', kind: 'allow_once' },
            { id: 'allow_always', label: 'Permitir na sessão', kind: 'allow_session' },
            { id: 'reject_once', label: 'Recusar', kind: 'deny' }
          ]

    const toolTitle =
      typeof toolCall?.title === 'string' && toolCall.title.trim()
        ? toolCall.title
        : 'Executar ferramenta'
    const toolName = typeof toolCall?.kind === 'string' ? toolCall.kind : toolTitle

    if (permissionMode === 'auto' || this.sessionAllowedTools.has(toolName)) {
      const allowOption =
        fallbackOptions.find((o) => o.kind === 'allow_once') ??
        fallbackOptions.find((o) => o.kind === 'allow_session') ??
        fallbackOptions[0]
      return {
        outcome: {
          outcome: 'selected',
          optionId: allowOption.id
        }
      }
    }

    const callbacks = this.activeCallbacks
    if (!callbacks) {
      return { outcome: { outcome: 'cancelled' } }
    }

    const decision = await callbacks.onPermissionRequest({
      title: toolTitle,
      toolName,
      inputPreview: stringifyPreview(toolCall?.rawInput),
      options: fallbackOptions
    })

    if (decision.kind === 'allow_session') {
      this.sessionAllowedTools.add(toolName)
    }

    return {
      outcome: {
        outcome: 'selected',
        optionId: decision.optionId
      }
    }
  }
}

function extractCurrentModel(response: Record<string, unknown> | undefined): string | undefined {
  const models = asRecord(response?.models)
  if (typeof models?.currentModelId === 'string') return models.currentModelId
  return undefined
}
