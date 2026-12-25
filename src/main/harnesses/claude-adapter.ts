import { loadAttachments, reportUsage } from './turn-context'
import { query, type SDKUserMessage } from '@anthropic-ai/claude-agent-sdk'
import type { PermissionMode } from '../../shared/types'
import type {
  AgentHarnessAdapter,
  HarnessSessionConfig,
  HarnessTurnCallbacks
} from './types'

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

export class ClaudeAdapter implements AgentHarnessAdapter {
  readonly id = 'claude' as const
  private activeAbort: AbortController | null = null
  private activeQuery: ReturnType<typeof query> | null = null
  private livePermissionMode: PermissionMode = 'ask'
  private sessionAllowedTools = new Set<string>()
  private claudeSessionId: string | undefined

  setPermissionMode(mode: PermissionMode): void {
    this.livePermissionMode = mode
    if (mode === 'ask') {
      this.sessionAllowedTools.clear()
    }
    if (this.activeQuery) {
      void this.activeQuery
        .setPermissionMode(mode === 'auto' ? 'bypassPermissions' : 'default')
        .catch(() => {
          // Ignore if query stream has already closed
        })
    }
  }

  async sendPrompt(
    prompt: string,
    config: HarnessSessionConfig,
    callbacks: HarnessTurnCallbacks
  ): Promise<void> {
    const abortController = new AbortController()
    this.activeAbort = abortController
    this.livePermissionMode = config.permissionMode

    const resumeId = config.nativeSessionId ?? this.claudeSessionId
    let emittedTextViaStream = false

    try {
      const options: Record<string, unknown> = {
        cwd: config.cwd,
        env: config.env,
        pathToClaudeCodeExecutable: config.executablePath,
        includePartialMessages: true,
        abortController,
        ...(resumeId ? { resume: resumeId } : {}),
        ...(config.model?.trim() ? { model: config.model.trim() } : {}),
        ...(config.systemPrompt?.trim()
          ? {
              systemPrompt: {
                type: 'preset',
                preset: 'claude_code',
                append: config.systemPrompt.trim()
              }
            }
          : {})
      }

      if (config.kingProfile) {
        options.tools = []
        options.settingSources = []
        options.persistSession = false
        options.systemPrompt = config.systemPrompt
      }
      if (config.strictMcp) {
        options.strictMcpConfig = true
      }

      if (config.mcpServers && config.mcpServers.length > 0) {
        const mcpRecord: Record<string, unknown> = {}
        for (const s of config.mcpServers) {
          if (!s.enabled) continue
          if (s.transport === 'http' && s.url) {
            mcpRecord[s.name] = {
              type: 'http',
              url: s.url,
              ...(s.headers && Object.keys(s.headers).length > 0 ? { headers: s.headers } : {})
            }
          } else if (s.command) {
            mcpRecord[s.name] = {
              command: s.command,
              args: s.args ?? [],
              ...(s.env && Object.keys(s.env).length > 0 ? { env: s.env } : {})
            }
          }
        }
        if (Object.keys(mcpRecord).length > 0 || config.strictMcp) {
          options.mcpServers = mcpRecord
        }
      } else if (config.strictMcp) {
        options.mcpServers = {}
      }

      options.permissionMode =
        config.permissionMode === 'auto' ? 'bypassPermissions' : 'default'
      options.allowDangerouslySkipPermissions = true
      options.canUseTool = async (toolName: string, input: Record<string, unknown>) => {
        if (this.livePermissionMode === 'auto' || this.sessionAllowedTools.has(toolName)) {
          return { behavior: 'allow' as const, updatedInput: input }
        }

        const decision = await callbacks.onPermissionRequest({
          title: `Allow ${toolName}`,
          toolName,
          inputPreview: stringifyPreview(input),
          options: [
            { id: 'allow_once', label: 'Approve', kind: 'allow_once' },
            { id: 'allow_session', label: 'Allow for session', kind: 'allow_session' },
            { id: 'deny', label: 'Deny', kind: 'deny' }
          ]
        })

        if (decision.kind === 'deny') {
          return { behavior: 'deny' as const, message: 'Denied by user.' }
        }
        if (decision.kind === 'allow_session') {
          this.sessionAllowedTools.add(toolName)
        }
        return { behavior: 'allow' as const, updatedInput: input }
      }

      const { images, documents } = await loadAttachments(config.attachmentPaths)
      async function* input(): AsyncGenerator<SDKUserMessage> {
        yield {
          type: 'user',
          parent_tool_use_id: null,
          message: {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              ...documents.map(({ name, text }) => ({
                type: 'document',
                title: name,
                source: { type: 'text', media_type: 'text/plain', data: text }
              } as const)),
              ...images.map(({ mimeType, data }) => ({
                type: 'image',
                source: { type: 'base64', media_type: mimeType, data }
              } as const))
            ]
          }
        }
      }
      const stream = query({
        prompt: images.length || documents.length ? input() : prompt,
        options: options as Parameters<typeof query>[0]['options']
      })
      this.activeQuery = stream

      for await (const rawMessage of stream) {
        const msg = asRecord(rawMessage)
        if (!msg) continue

        if (typeof msg.session_id === 'string' && msg.session_id !== this.claudeSessionId) {
          this.claudeSessionId = msg.session_id
          callbacks.onEvent({
            type: 'session.ready',
            nativeSessionId: msg.session_id,
            model: typeof msg.model === 'string' ? msg.model : undefined
          })
        }

        if (msg.type === 'stream_event') {
          const ev = asRecord(msg.event)
          if (!ev) continue
          if (ev.type === 'content_block_delta') {
            const delta = asRecord(ev.delta)
            if (delta?.type === 'text_delta' && typeof delta.text === 'string') {
              emittedTextViaStream = true
              callbacks.onEvent({ type: 'message.delta', text: delta.text })
            } else if (delta?.type === 'thinking_delta' && typeof delta.thinking === 'string') {
              callbacks.onEvent({ type: 'thinking.delta', text: delta.thinking })
            }
          }
          continue
        }

        if (msg.type === 'assistant') {
          const messageObj = asRecord(msg.message)
          const content = Array.isArray(messageObj?.content) ? messageObj.content : []
          for (const block of content) {
            const b = asRecord(block)
            if (!b) continue
            if (b.type === 'text' && typeof b.text === 'string' && !emittedTextViaStream) {
              callbacks.onEvent({ type: 'message.delta', text: b.text })
            } else if (b.type === 'tool_use' && typeof b.id === 'string') {
              callbacks.onEvent({
                type: 'tool.started',
                toolCallId: b.id,
                title: typeof b.name === 'string' ? b.name : 'Tool',
                kind: typeof b.name === 'string' ? b.name : undefined,
                input: stringifyPreview(b.input)
              })
            }
          }
          continue
        }

        if (msg.type === 'user') {
          const messageObj = asRecord(msg.message)
          const content = Array.isArray(messageObj?.content) ? messageObj.content : []
          for (const block of content) {
            const b = asRecord(block)
            if (!b || b.type !== 'tool_result' || typeof b.tool_use_id !== 'string') continue
            callbacks.onEvent({
              type: 'tool.updated',
              toolCallId: b.tool_use_id,
              status: b.is_error === true ? 'failed' : 'completed',
              output: stringifyPreview(b.content)
            })
          }
          continue
        }

        if (msg.type === 'result') {
          reportUsage(callbacks, asRecord(msg.usage), msg.total_cost_usd)
          if (msg.is_error === true) {
            const errText =
              typeof msg.result === 'string' ? msg.result : 'Claude Code returned an error.'
            callbacks.onEvent({ type: 'turn.error', message: errText })
            return
          }
          callbacks.onEvent({
            type: 'turn.completed',
            stopReason: typeof msg.subtype === 'string' ? msg.subtype : undefined
          })
          return
        }
      }

      callbacks.onEvent({ type: 'turn.completed' })
    } catch (error) {
      if (abortController.signal.aborted) {
        callbacks.onEvent({ type: 'turn.completed', stopReason: 'cancelled' })
      } else {
        const message = error instanceof Error ? error.message : String(error)
        callbacks.onEvent({ type: 'turn.error', message })
      }
    } finally {
      if (this.activeAbort === abortController) {
        this.activeAbort = null
      }
      this.activeQuery = null
    }
  }

  async cancel(): Promise<void> {
    this.activeAbort?.abort()
  }

  async dispose(): Promise<void> {
    this.activeAbort?.abort()
    this.activeAbort = null
    this.sessionAllowedTools.clear()
  }
}
