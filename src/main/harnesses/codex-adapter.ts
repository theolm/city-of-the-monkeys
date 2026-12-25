import { isImagePath } from '../../shared/file-links'
import { reportUsage } from './turn-context'
import { JsonRpcStdioClient } from './json-rpc-stdio'
import { discoverNativeMcpServers } from '../mcp/mcp-discovery'
import type { McpServerConfig, PermissionMode } from '../../shared/types'
import type {
  AgentHarnessAdapter,
  HarnessSessionConfig,
  HarnessTurnCallbacks
} from './types'

function buildCodexMcpOverrideArgs(
  strictMcp: boolean,
  selectedServers: McpServerConfig[] | undefined
): string[] {
  const args: string[] = []
  const enabledSelected = (selectedServers ?? []).filter((s) => s.enabled)
  const selectedNames = new Set(enabledSelected.map((s) => s.name))

  if (strictMcp) {
    const nativeCodex = discoverNativeMcpServers().filter((s) => s.source === 'codex')
    for (const srv of nativeCodex) {
      if (!selectedNames.has(srv.name)) {
        args.push('-c', `mcp_servers.${JSON.stringify(srv.name)}.enabled=false`)
      }
    }
  }

  for (const srv of enabledSelected) {
    const key = JSON.stringify(srv.name)
    args.push('-c', `mcp_servers.${key}.enabled=true`)
    if (srv.transport === 'http' && srv.url) {
      args.push('-c', `mcp_servers.${key}.url=${JSON.stringify(srv.url)}`)
    } else if (srv.command) {
      args.push('-c', `mcp_servers.${key}.command=${JSON.stringify(srv.command)}`)
      if (srv.args && srv.args.length > 0) {
        args.push('-c', `mcp_servers.${key}.args=${JSON.stringify(srv.args)}`)
      }
    }
  }

  return args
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

export class CodexAdapter implements AgentHarnessAdapter {
  readonly id = 'codex' as const
  private client: JsonRpcStdioClient | null = null
  private activeCwd: string | null = null
  private activeStrictMcp: boolean | null = null
  private threadId: string | null = null
  private usageBaseline: Record<string, number> = {}
  private activeTurnId: string | null = null
  private activeCallbacks: HarnessTurnCallbacks | null = null
  private resolveTurn: (() => void) | null = null
  private rejectTurn: ((error: Error) => void) | null = null
  private activePermissionMode: PermissionMode = 'ask'
  private threadPermissionMode: PermissionMode | null = null
  private sessionAllowedKinds = new Set<string>()

  setPermissionMode(mode: PermissionMode): void {
    this.activePermissionMode = mode
    if (mode === 'ask') {
      this.sessionAllowedKinds.clear()
    }
  }

  async sendPrompt(
    prompt: string,
    config: HarnessSessionConfig,
    callbacks: HarnessTurnCallbacks
  ): Promise<void> {
    this.activePermissionMode = config.permissionMode

    try {
      // Keep activeCallbacks unset during ensureThread so historical thread/resume notifications
      // never leak into the new assistant message.
      this.activeCallbacks = null
      await this.ensureThread(config, callbacks)

      if (!this.client || !this.threadId) {
        throw new Error('Codex app-server thread could not be established')
      }

      const turnDone = new Promise<void>((resolve, reject) => {
        this.resolveTurn = resolve
        this.rejectTurn = reject
      })

      this.usageBaseline = {}
      this.activeCallbacks = callbacks
      const started = await this.client.request<Record<string, unknown>>(
        'turn/start',
        {
          threadId: this.threadId,
          input: [
            { type: 'text', text: prompt },
            ...(config.attachmentPaths ?? []).filter(isImagePath).map(path => ({ type: 'localImage', path }))
          ]
        },
        30_000
      )

      const turn = asRecord(started?.turn)
      this.activeTurnId = typeof turn?.id === 'string' ? turn.id : null

      await turnDone
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      callbacks.onEvent({ type: 'turn.error', message })
    } finally {
      this.activeCallbacks = null
      this.activeTurnId = null
      this.resolveTurn = null
      this.rejectTurn = null
    }
  }

  async cancel(): Promise<void> {
    if (this.client && !this.client.isClosed && this.threadId && this.activeTurnId) {
      try {
        await this.client.request(
          'turn/interrupt',
          { threadId: this.threadId, turnId: this.activeTurnId },
          5_000
        )
      } catch {
        // ignore interrupt failure
      }
    }
  }

  async dispose(): Promise<void> {
    const existing = this.client
    this.client = null
    this.threadId = null
    this.activeCwd = null
    this.activeStrictMcp = null
    this.activeTurnId = null
    this.threadPermissionMode = null
    this.sessionAllowedKinds.clear()
    this.rejectTurn?.(new Error('Codex session disposed'))
    this.resolveTurn = null
    this.rejectTurn = null
    if (existing) {
      await existing.dispose()
    }
  }

  private async ensureThread(
    config: HarnessSessionConfig,
    callbacks: HarnessTurnCallbacks
  ): Promise<void> {
    const strictMcp = Boolean(config.strictMcp)
    if (
      !this.client ||
      this.client.isClosed ||
      this.activeCwd !== config.cwd ||
      this.activeStrictMcp !== strictMcp
    ) {
      await this.dispose()

      const mcpArgs = buildCodexMcpOverrideArgs(strictMcp, config.mcpServers)
      const env = { ...config.env }
      if (config.kingProfile) {
        const header = config.mcpServers?.find(s => s.name === 'cotm')?.headers?.Authorization
        if (!header?.startsWith('Bearer ')) throw Error('Missing King MCP credentials.')
        env.COTM_TURN_TOKEN = header.slice(7)
        mcpArgs.push('-c', 'mcp_servers.cotm.bearer_token_env_var="COTM_TURN_TOKEN"')
      }
      const args = [...mcpArgs, 'app-server']
      this.client = new JsonRpcStdioClient(
        config.kingProfile ? '/usr/bin/sandbox-exec' : config.executablePath,
        config.kingProfile
          ? ['-p', config.kingProfile, config.executablePath, ...args]
          : args,
        { cwd: config.cwd, env },
        {
          onNotification: (method, params) => this.handleNotification(method, params),
          onRequest: (method, params) => this.handleIncomingRequest(method, params),
          onExit: () => {
            this.threadId = null
            this.rejectTurn?.(new Error('Codex app-server exited unexpectedly'))
          }
        }
      )
      this.activeCwd = config.cwd
      this.activeStrictMcp = strictMcp

      await this.client.request(
        'initialize',
        {
          clientInfo: {
            name: 'city_of_the_monkeys',
            title: 'City of the Monkeys',
            version: '0.1.0'
          },
          capabilities: {
            experimentalApi: true
          }
        },
        30_000
      )
      this.client.notify('initialized')
    }

    const approvalPolicy = config.permissionMode === 'auto' ? 'never' : 'on-request'
    const sandbox = config.kingProfile
      ? 'read-only'
      : config.permissionMode === 'auto' ? 'danger-full-access' : 'workspace-write'
    if (this.client && this.threadId && this.threadPermissionMode !== config.permissionMode) {
      try {
        await this.client.request<Record<string, unknown>>(
          'thread/resume',
          {
            threadId: this.threadId,
            cwd: config.cwd,
            approvalPolicy,
            sandbox
          },
          30_000
        )
        this.threadPermissionMode = config.permissionMode
      } catch {
        // If resume fails, force creating a fresh thread below
        this.threadId = null
      }
    }

    if (!this.threadId && this.client) {
      if (config.nativeSessionId) {
        try {
          const resumed = await this.client.request<Record<string, unknown>>(
            'thread/resume',
            {
              threadId: config.nativeSessionId,
              cwd: config.cwd,
              approvalPolicy,
              sandbox
            },
            30_000
          )
          const thread = asRecord(resumed?.thread)
          if (typeof thread?.id === 'string') {
            this.threadId = thread.id
            this.threadPermissionMode = config.permissionMode
          }
        } catch {
          // Fall back to starting a new thread
        }
      }

      if (!this.threadId) {
        const created = await this.client.request<Record<string, unknown>>(
          'thread/start',
          {
            cwd: config.cwd,
            approvalPolicy,
            sandbox,
            ...(config.model?.trim() ? { model: config.model.trim() } : {}),
            ...(config.systemPrompt?.trim()
              ? { baseInstructions: config.systemPrompt.trim() }
              : {})
          },
          30_000
        )
        const thread = asRecord(created?.thread)
        const id = typeof thread?.id === 'string' ? thread.id : undefined
        if (!id) {
          throw new Error('Codex app-server did not return a thread id')
        }
        this.threadId = id
        this.threadPermissionMode = config.permissionMode
      }

      callbacks.onEvent({
        type: 'session.ready',
        nativeSessionId: this.threadId
      })
    }
  }

  private handleNotification(method: string, params: unknown): void {
    const callbacks = this.activeCallbacks
    if (!callbacks) return
    const p = asRecord(params) ?? {}

    if (method === 'thread/tokenUsage/updated') {
      if (p.threadId && p.threadId !== this.threadId) return
      if (this.activeTurnId && p.turnId && p.turnId !== this.activeTurnId) return
      const usage = asRecord(p.tokenUsage)
      const last = asRecord(usage?.last)
      const total = asRecord(usage?.total)
      // A turn may contain multiple model calls. Remove earlier turns from the thread totals.
      const turn = { ...last }
      for (const key of ['inputTokens', 'outputTokens', 'cachedInputTokens']) {
        const cumulative = total?.[key]
        const recent = last?.[key]
        if (typeof cumulative !== 'number' || typeof recent !== 'number') continue
        this.usageBaseline[key] ??= cumulative - recent
        turn[key] = cumulative - this.usageBaseline[key]
      }
      reportUsage(callbacks, turn)
      return
    }

    if (method === 'item/agentMessage/delta') {
      const delta = typeof p.delta === 'string' ? p.delta : undefined
      if (delta) callbacks.onEvent({ type: 'message.delta', text: delta })
      return
    }

    if (method === 'item/reasoning/summaryTextDelta' || method === 'item/reasoning/textDelta') {
      const delta = typeof p.delta === 'string' ? p.delta : undefined
      if (delta) callbacks.onEvent({ type: 'thinking.delta', text: delta })
      return
    }

    if (method === 'item/started') {
      const item = asRecord(p.item)
      if (!item || typeof item.id !== 'string') return
      if (item.type === 'commandExecution' || item.type === 'fileChange' || item.type === 'mcpToolCall') {
        const title =
          item.type === 'commandExecution'
            ? typeof item.command === 'string'
              ? item.command
              : 'Command execution'
            : item.type === 'fileChange'
              ? 'File change'
              : typeof item.tool === 'string'
                ? item.tool
                : 'Tool call'
        callbacks.onEvent({
          type: 'tool.started',
          toolCallId: item.id,
          title,
          kind: String(item.type),
          input: stringifyPreview(item.command ?? item.changes ?? item.arguments)
        })
      }
      return
    }

    if (method === 'item/completed') {
      const item = asRecord(p.item)
      if (!item || typeof item.id !== 'string') return
      if (item.type === 'commandExecution' || item.type === 'fileChange' || item.type === 'mcpToolCall') {
        const failed = item.status === 'failed' || item.status === 'declined'
        callbacks.onEvent({
          type: 'tool.updated',
          toolCallId: item.id,
          status: failed ? 'failed' : 'completed',
          output: stringifyPreview(item.aggregatedOutput ?? item.result ?? item.error)
        })
      }
      return
    }

    if (method === 'turn/completed') {
      const turn = asRecord(p.turn)
      const status = typeof turn?.status === 'string' ? turn.status : undefined
      if (status === 'failed') {
        const err = asRecord(turn?.error)
        const message = typeof err?.message === 'string' ? err.message : 'Codex turn failed'
        callbacks.onEvent({ type: 'turn.error', message })
      } else {
        callbacks.onEvent({ type: 'turn.completed', stopReason: status })
      }
      this.resolveTurn?.()
      return
    }

    if (method === 'error') {
      const message = typeof p.message === 'string' ? p.message : 'Codex app-server error'
      callbacks.onEvent({ type: 'turn.error', message })
      this.resolveTurn?.()
    }
  }

  private async handleIncomingRequest(method: string, params: unknown): Promise<unknown> {
    if (
      method !== 'item/commandExecution/requestApproval' &&
      method !== 'item/fileChange/requestApproval'
    ) {
      throw new Error(`Unsupported Codex request: ${method}`)
    }

    const p = asRecord(params) ?? {}
    const kind = method === 'item/commandExecution/requestApproval' ? 'command' : 'fileChange'

    if (this.activePermissionMode === 'auto' || this.sessionAllowedKinds.has(kind)) {
      return { decision: 'accept' }
    }

    const callbacks = this.activeCallbacks
    if (!callbacks) {
      return { decision: 'decline' }
    }

    const title =
      kind === 'command'
        ? `Run command: ${typeof p.command === 'string' ? p.command : 'shell'}`
        : 'Apply file change'

    const decision = await callbacks.onPermissionRequest({
      title,
      toolName: kind,
      description: typeof p.reason === 'string' ? p.reason : undefined,
      inputPreview: stringifyPreview(p.command ?? p.changes ?? p),
      options: [
        { id: 'accept', label: 'Approve', kind: 'allow_once' },
        { id: 'acceptForSession', label: 'Allow for session', kind: 'allow_session' },
        { id: 'decline', label: 'Deny', kind: 'deny' }
      ]
    })

    if (decision.kind === 'allow_session') {
      this.sessionAllowedKinds.add(kind)
      return { decision: 'acceptForSession' }
    }
    if (decision.kind === 'deny') {
      return { decision: 'decline' }
    }
    return { decision: 'accept' }
  }
}
