import { loadAttachments, reportUsage } from './turn-context'
import { JsonRpcStdioClient } from './json-rpc-stdio'
import type {
  AgentHarnessAdapter,
  HarnessSessionConfig,
  HarnessTurnCallbacks
} from './types'
import type { McpServerConfig, PermissionOption, ToolCallStatus } from '../../shared/types'

export function formatAcpMcpServers(servers: McpServerConfig[] | undefined): unknown[] {
  if (!servers || servers.length === 0) return []
  return servers
    .filter((s) => s.enabled)
    .map((s) => {
      if (s.transport === 'http' && s.url) {
        return {
          type: 'http',
          name: s.name,
          url: s.url,
          headers: Object.entries(s.headers ?? {}).map(([name, value]) => ({ name, value }))
        }
      }
      return {
        name: s.name,
        command: s.command ?? '',
        args: s.args ?? [],
        env: Object.entries(s.env ?? {}).map(([name, value]) => ({ name, value }))
      }
    })
}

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
  private spawnedPermissionMode: 'ask' | 'auto' | null = null
  private livePermissionMode: 'ask' | 'auto' = 'ask'
  private activeStrictMcp: boolean | null = null
  private supportsImages = false
  private supportsResources = false
  private acpSessionId: string | null = null
  private activeCallbacks: HarnessTurnCallbacks | null = null
  private sessionAllowedTools = new Set<string>()
  private appliedSystemPrompt = false

  setPermissionMode(mode: 'ask' | 'auto'): void {
    this.livePermissionMode = mode
    if (mode === 'ask') {
      this.sessionAllowedTools.clear()
    }
  }

  async sendPrompt(
    prompt: string,
    config: HarnessSessionConfig,
    callbacks: HarnessTurnCallbacks
  ): Promise<void> {
    this.livePermissionMode = config.permissionMode

    try {
      // Keep activeCallbacks unset during ensureSession so historical session/load replays
      // never leak into the new assistant message.
      this.activeCallbacks = null
      await this.ensureSession(config, callbacks)

      if (!this.client || !this.acpSessionId) {
        throw new Error('Antigravity ACP session could not be established')
      }

      const effectivePrompt =
        !this.appliedSystemPrompt && config.systemPrompt?.trim()
          ? `<system_instructions>\n${config.systemPrompt.trim()}\n</system_instructions>\n\n${prompt}`
          : prompt
      const { images, documents } = await loadAttachments(
        config.attachmentPaths, this.supportsImages, this.supportsResources
      )
      this.appliedSystemPrompt = true

      this.activeCallbacks = callbacks
      const result = await this.client.request<Record<string, unknown>>(
        'session/prompt',
        {
          sessionId: this.acpSessionId,
          prompt: [
            { type: 'text', text: effectivePrompt },
            ...images.map(image => ({ type: 'image', ...image })),
            ...documents.map(({ uri, text }) => ({
              type: 'resource', resource: { uri, text, mimeType: 'text/plain' }
            }))
          ]
        },
        0
      )

      reportUsage(callbacks, asRecord(result?.usage))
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
    this.spawnedPermissionMode = null
    this.activeStrictMcp = null
    this.appliedSystemPrompt = false
    this.sessionAllowedTools.clear()
    if (existing) {
      await existing.dispose()
    }
  }

  private async ensureSession(
    config: HarnessSessionConfig,
    callbacks: HarnessTurnCallbacks
  ): Promise<void> {
    const strictMcp = Boolean(config.strictMcp)
    const needsRestart =
      !this.client ||
      this.client.isClosed ||
      this.activeCwd !== config.cwd ||
      this.spawnedPermissionMode !== config.permissionMode ||
      this.activeStrictMcp !== strictMcp

    if (needsRestart) {
      await this.dispose()

      const args = ['acp', '--stdio']
      if (config.kingProfile) args.push('--sandbox')
      if (config.permissionMode === 'auto') {
        args.push('--dangerously-skip-permissions')
      }
      if (strictMcp) {
        args.push('--include-default-customizations=false')
      }

      this.client = new JsonRpcStdioClient(
        config.kingProfile ? '/usr/bin/sandbox-exec' : config.executablePath,
        config.kingProfile
          ? ['-p', config.kingProfile, config.executablePath, ...args]
          : args,
        { cwd: config.cwd, env: config.env },
        {
          onNotification: (method, params) => this.handleNotification(method, params),
          onRequest: (method, params) => this.handleIncomingRequest(method, params),
          onExit: () => {
            this.acpSessionId = null
          }
        }
      )

      this.activeCwd = config.cwd
      this.spawnedPermissionMode = config.permissionMode
      this.activeStrictMcp = strictMcp

      const init = await this.client.request<Record<string, unknown>>(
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
      const capabilities = asRecord(init?.agentCapabilities)
      const prompts = asRecord(capabilities?.promptCapabilities)
      this.supportsImages = prompts?.image === true
      this.supportsResources = prompts?.embeddedContext === true
    }

    if (!this.acpSessionId && this.client) {
      let model: string | undefined
      const acpMcpServers = formatAcpMcpServers(config.mcpServers)

      if (config.nativeSessionId) {
        try {
          const loaded = await this.client.request<Record<string, unknown>>(
            'session/load',
            {
              sessionId: config.nativeSessionId,
              cwd: config.cwd,
              mcpServers: acpMcpServers
            },
            30_000
          )
          this.acpSessionId = config.nativeSessionId
          this.appliedSystemPrompt = true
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
            mcpServers: acpMcpServers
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

      if (config.model?.trim()) {
        try {
          await this.client.request(
            'session/set_model',
            { sessionId: this.acpSessionId, modelId: config.model.trim() },
            10_000
          )
          model = config.model.trim()
        } catch {
          // Ignore if CLI version does not advertise session/set_model
        }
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
    const updateMeta = asRecord(update._meta)
    if (updateMeta?.isReplay === true) return

    const kind = update.sessionUpdate
    if (kind === 'usage_update') {
      const cost = asRecord(update.cost)
      callbacks.onEvent({
        type: 'session.usage',
        contextTokens: typeof update.used === 'number' ? update.used : undefined,
        costUsd: cost?.currency === 'USD' && typeof cost.amount === 'number' ? cost.amount : undefined
      })
      reportUsage(callbacks, asRecord(update.usage) ?? update)
      return
    }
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
    params: unknown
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
            { id: 'allow_once', label: 'Approve', kind: 'allow_once' },
            { id: 'allow_always', label: 'Allow for session', kind: 'allow_session' },
            { id: 'reject_once', label: 'Deny', kind: 'deny' }
          ]

    const toolTitle =
      typeof toolCall?.title === 'string' && toolCall.title.trim()
        ? toolCall.title
        : 'Run tool'
    const toolName = acpPermissionToolName(toolCall, toolTitle)

    if (this.livePermissionMode === 'auto' || this.sessionAllowedTools.has(toolName)) {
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

// ACP groups MCP and shell operations under "execute". Preserve the
// server/tool identity so a grant never covers arbitrary commands.
export function acpPermissionToolName(toolCall: Record<string,unknown> | undefined, title:string):string {
  const input=asRecord(toolCall?.rawInput)
  if(toolCall?.kind==='execute' && typeof input?.ServerName==='string' && typeof input.ToolName==='string' && title==='MCP Tool '+input.ToolName){
    return 'mcp__'+input.ServerName+'__'+input.ToolName
  }
  const fallback=typeof toolCall?.kind==='string'?toolCall.kind:title
  return /^(mcp__|cotm_)/.test(fallback)?'unverified':fallback
}

function extractCurrentModel(response: Record<string, unknown> | undefined): string | undefined {
  const models = asRecord(response?.models)
  if (typeof models?.currentModelId === 'string') return models.currentModelId
  return undefined
}
