import { sumUsage } from '../../shared/usage'
import { randomUUID } from 'node:crypto'
import type {
  ChatMessage,
  ChatSession,
  HarnessId,
  HarnessStatus,
  PendingPermissionRequest,
  PermissionMode,
  SessionStreamEvent,
  ToolCallRecord
} from '../../shared/types'
import type { LocalStore } from '../storage/store'
import { readSkillInstructions } from '../skills/skill-service'
import { discoverHarnesses, resolveShellEnv } from './cli-discovery'
import { AntigravityAdapter } from './antigravity-adapter'
import { ClaudeAdapter } from './claude-adapter'
import { CodexAdapter } from './codex-adapter'
import type { AgentHarnessAdapter, NormalizedChatEvent, PermissionDecision } from './types'

type PendingApprovalResolver = {
  request: PendingPermissionRequest
  resolve: (decision: PermissionDecision) => void
}

export function createAdapter(harnessId: HarnessId): AgentHarnessAdapter {
  switch (harnessId) {
    case 'antigravity':
      return new AntigravityAdapter()
    case 'claude':
      return new ClaudeAdapter()
    case 'codex':
      return new CodexAdapter()
  }
}

function resolveAutoApproveDecision(
  options: PendingPermissionRequest['options']
): PermissionDecision {
  // Prefer allow_once over allow_session so switching back to 'ask' later resumes prompting
  const option =
    options.find((o) => o.kind === 'allow_once') ??
    options.find((o) => o.kind === 'allow_session') ??
    options.find((o) => o.kind !== 'deny') ??
    options[0]

  return {
    optionId: option?.id ?? 'allow_once',
    kind: option?.kind === 'allow_session' ? 'allow_session' : 'allow_once'
  }
}

export class SessionManager {
  private readonly adapters = new Map<string, AgentHarnessAdapter>()
  private readonly pendingPermissions = new Map<string, PendingApprovalResolver>()
  private readonly liveMessages = new Map<string, ChatMessage[]>()
  private harnessCache: HarnessStatus[] = []

  constructor(
    private readonly store: LocalStore,
    private readonly emitEvent: (event: SessionStreamEvent) => void,
    private readonly adapterFactory: (harnessId: HarnessId) => AgentHarnessAdapter = createAdapter
  ) {}

  async refreshHarnesses(): Promise<HarnessStatus[]> {
    this.harnessCache = await discoverHarnesses()
    return this.harnessCache
  }

  async getHarnesses(): Promise<HarnessStatus[]> {
    if (this.harnessCache.length === 0) {
      return this.refreshHarnesses()
    }
    return this.harnessCache
  }

  listSessions(): ChatSession[] {
    return this.store.listSessions()
  }

  getMessages(sessionId: string): ChatMessage[] {
    const live = this.liveMessages.get(sessionId)
    if (live) return live
    return this.store.getMessages(sessionId)
  }

  getPendingPermissions(sessionId: string): PendingPermissionRequest[] {
    const results: PendingPermissionRequest[] = []
    for (const entry of this.pendingPermissions.values()) {
      if (entry.request.sessionId === sessionId) {
        results.push(entry.request)
      }
    }
    return results
  }

  createSession(
    projectId: string,
    harnessId: HarnessId,
    permissionMode: PermissionMode = 'ask',
    options?: {
      title?: string
      workflowId?: string
      workingDir?: string
      agentId?: string
      model?: string
    }
  ): ChatSession {
    const project = this.store.getProject(projectId)
    if (!project) {
      throw new Error(`Project not found: ${projectId}`)
    }
    const now = Date.now()
    const session: ChatSession = {
      id: randomUUID(),
      projectId,
      harnessId,
      title: options?.title ?? 'New chat',
      permissionMode,
      agentId: options?.agentId,
      model: options?.model,
      workflowId: options?.workflowId,
      workingDir: options?.workingDir,
      isRunning: false,
      createdAt: now,
      updatedAt: now
    }
    this.store.upsertSession(session)
    this.emitEvent({ type: 'session.updated', session })
    return session
  }

  renameSession(sessionId: string, title: string): ChatSession | undefined {
    const session = this.store.getSession(sessionId)
    if (!session) return undefined
    const updated: ChatSession = {
      ...session,
      title: title.trim() || session.title,
      updatedAt: Date.now()
    }
    this.store.upsertSession(updated)
    this.emitEvent({ type: 'session.updated', session: updated })
    return updated
  }

  setPermissionMode(sessionId: string, permissionMode: PermissionMode): ChatSession | undefined {
    const session = this.store.getSession(sessionId)
    if (!session) return undefined
    const updated: ChatSession = {
      ...session,
      permissionMode,
      updatedAt: Date.now()
    }
    this.store.upsertSession(updated)
    this.emitEvent({ type: 'session.updated', session: updated })

    // Keep parent workflow stage metadata in sync when toggling from a workflow stage
    if (updated.workflowId) {
      const workflow = this.store.getWorkflow(updated.workflowId)
      if (workflow) {
        let changed = false
        const stages = workflow.stages.map((stage) => {
          if (stage.sessionId === sessionId && stage.permissionMode !== permissionMode) {
            changed = true
            return { ...stage, permissionMode }
          }
          return stage
        })
        if (changed) {
          const updatedWorkflow = { ...workflow, stages, updatedAt: Date.now() }
          this.store.upsertWorkflow(updatedWorkflow)
          this.emitEvent({ type: 'workflow.updated', workflow: updatedWorkflow })
        }
      }
    }

    // Push live mode change to the active harness adapter
    this.adapters.get(sessionId)?.setPermissionMode?.(permissionMode)

    // Immediately auto-approve any pending tool cards when switching to auto-approve
    if (permissionMode === 'auto') {
      this.autoApprovePendingPermissionsForSession(sessionId)
    }

    return updated
  }

  setModel(sessionId: string, model?: string): ChatSession | undefined {
    const existing = this.store.getSession(sessionId)
    if (!existing) return undefined
    const normalized = model?.trim() || undefined
    if (existing.model === normalized) return existing

    const updated: ChatSession = {
      ...existing,
      model: normalized,
      updatedAt: Date.now()
    }
    this.store.upsertSession(updated)
    this.emitEvent({ type: 'session.updated', session: updated })
    return updated
  }

  async deleteSession(sessionId: string): Promise<void> {
    this.cancelPendingPermissionsForSession(sessionId)
    const adapter = this.adapters.get(sessionId)
    if (adapter) {
      this.adapters.delete(sessionId)
      await adapter.dispose()
    }
    this.liveMessages.delete(sessionId)
    this.store.removeSession(sessionId)
  }

  async disposeProjectSessions(sessionIds: string[]): Promise<void> {
    for (const sessionId of sessionIds) {
      this.cancelPendingPermissionsForSession(sessionId)
      const adapter = this.adapters.get(sessionId)
      if (adapter) {
        this.adapters.delete(sessionId)
        await adapter.dispose()
      }
      this.liveMessages.delete(sessionId)
    }
  }

  async sendMessage(sessionId: string, text: string, attachmentPaths?: string[]): Promise<void> {
    const turnPromise = await this.startTurn(sessionId, text, undefined, attachmentPaths)
    void turnPromise
  }

  async runTurnAndWait(
    sessionId: string,
    text: string,
    signal?: AbortSignal
  ): Promise<{ content: string; error?: string }> {
    const turnPromise = await this.startTurn(sessionId, text, signal)
    return turnPromise
  }

  private async startTurn(
    sessionId: string,
    text: string,
    signal?: AbortSignal,
    attachmentPaths?: string[]
  ): Promise<Promise<{ content: string; error?: string }>> {
    const trimmed = text.trim()
    if (!trimmed) return Promise.resolve({ content: '' })

    const session = this.store.getSession(sessionId)
    if (!session) throw new Error(`Session not found: ${sessionId}`)
    if (session.isRunning) throw new Error('A turn is already running in this session')

    const project = this.store.getProject(session.projectId)
    if (!project) throw new Error(`Project not found: ${session.projectId}`)

    const harnesses = await this.getHarnesses()
    signal?.throwIfAborted()
    const harnessStatus = harnesses.find((h) => h.id === session.harnessId)
    if (!harnessStatus?.installed || !harnessStatus.executablePath) {
      throw new Error(
        `CLI "${harnessStatus?.binaryName ?? session.harnessId}" was not found on PATH.`
      )
    }

    const messages = [...this.getMessages(sessionId)]
    this.liveMessages.set(sessionId, messages)

    const userMsg: ChatMessage = {
      id: randomUUID(),
      sessionId,
      role: 'user',
      content: trimmed,
      attachmentPaths,
      createdAt: Date.now()
    }
    messages.push(userMsg)
    this.emitEvent({ type: 'message.created', sessionId, message: userMsg })

    // Auto-title session from first user message
    const autoTitle =
      session.title === 'New chat'
        ? trimmed.replace(/\s+/g, ' ').slice(0, 48) + (trimmed.length > 48 ? '…' : '')
        : session.title

    const assistantMsg: ChatMessage = {
      id: randomUUID(),
      sessionId,
      role: 'assistant',
      content: '',
      thinking: '',
      toolCalls: [],
      createdAt: Date.now(),
      streaming: true
    }
    messages.push(assistantMsg)
    this.emitEvent({ type: 'message.created', sessionId, message: assistantMsg })

    const runningSession: ChatSession = {
      ...session,
      title: autoTitle,
      isRunning: true,
      updatedAt: Date.now()
    }
    this.store.upsertSession(runningSession)
    this.emitEvent({ type: 'session.updated', session: runningSession })

    let adapter = this.adapters.get(sessionId)
    if (!adapter) {
      adapter = this.adapterFactory(session.harnessId)
      this.adapters.set(sessionId, adapter)
    }

    const env = await resolveShellEnv()
    if (signal?.aborted) {
      this.finalizeTurn(sessionId, assistantMsg)
      return Promise.resolve({ content: '', error: 'Stopped by user.' })
    }
    const targetCwd = runningSession.workingDir || project.path

    // Resolve optional AgentProfile (system prompt, skills, MCP servers, model)
    const agent = runningSession.agentId
      ? this.store.getAgent(runningSession.agentId)
      : undefined
    const effectiveModel = runningSession.model || agent?.model

    let composedSystemPrompt = agent?.systemPrompt?.trim() || ''
    if (agent && agent.skillIds.length > 0) {
      const skills = readSkillInstructions(agent.skillIds, targetCwd)
      if (skills.length > 0) {
        const skillBlocks = skills
          .map((sk) => `### Skill: ${sk.name}\n${sk.body}`)
          .join('\n\n')
        composedSystemPrompt = composedSystemPrompt
          ? `${composedSystemPrompt}\n\n## Attached Skills\n\n${skillBlocks}`
          : `## Attached Skills\n\n${skillBlocks}`
      }
    }

    const allMcpServers = this.store.listMcpServers()
    const attachedMcpServers = agent
      ? allMcpServers.filter((m) => m.enabled && agent.mcpServerIds.includes(m.id))
      : []

    const handleEvent = (event: NormalizedChatEvent): void => {
      this.applyEvent(sessionId, assistantMsg, event)
    }

    const handlePermissionRequest = async (input: {
      title: string
      description?: string
      toolName?: string
      inputPreview?: string
      options: PendingPermissionRequest['options']
    }): Promise<PermissionDecision> => {
      if (signal?.aborted) {
        return { kind: 'deny', optionId: input.options.find(o => o.kind === 'deny')?.id ?? 'deny' }
      }
      // Check live session permission mode so mid-turn toggles to Auto-approve take effect immediately
      const liveSession = this.store.getSession(sessionId)
      if (liveSession?.permissionMode === 'auto') {
        return resolveAutoApproveDecision(input.options)
      }

      const requestId = randomUUID()
      const request: PendingPermissionRequest = {
        requestId,
        sessionId,
        title: input.title,
        description: input.description,
        toolName: input.toolName,
        inputPreview: input.inputPreview,
        options: input.options,
        createdAt: Date.now()
      }

      this.emitEvent({ type: 'permission.requested', request })

      return new Promise<PermissionDecision>((resolve) => {
        this.pendingPermissions.set(requestId, { request, resolve })
      })
    }

    const turnPromise = adapter
      .sendPrompt(
        trimmed,
        {
          cwd: targetCwd,
          attachmentPaths,
          executablePath: harnessStatus.executablePath,
          env,
          permissionMode: runningSession.permissionMode,
          nativeSessionId: runningSession.nativeSessionId,
          model: effectiveModel,
          systemPrompt: composedSystemPrompt || undefined,
          mcpServers: attachedMcpServers,
          strictMcp: Boolean(agent?.strictMcp)
        },
        {
          onEvent: handleEvent,
          onPermissionRequest: handlePermissionRequest
        }
      )
      .then(() => ({
        content: assistantMsg.content,
        error: assistantMsg.error
      }))
      .finally(() => {
        this.finalizeTurn(sessionId, assistantMsg)
      })

    return turnPromise
  }

  async stopTurn(sessionId: string): Promise<void> {
    this.cancelPendingPermissionsForSession(sessionId)
    const adapter = this.adapters.get(sessionId)
    if (adapter) {
      await adapter.cancel()
    }
  }

  respondPermission(requestId: string, optionId: string): void {
    const entry = this.pendingPermissions.get(requestId)
    if (!entry) return
    this.pendingPermissions.delete(requestId)

    const option =
      entry.request.options.find((o) => o.id === optionId) ??
      entry.request.options.find((o) => o.kind === 'deny') ?? {
        id: optionId,
        label: optionId,
        kind: 'deny' as const
      }

    this.emitEvent({
      type: 'permission.resolved',
      sessionId: entry.request.sessionId,
      requestId
    })

    entry.resolve({ optionId: option.id, kind: option.kind })
  }

  async disposeAll(): Promise<void> {
    for (const sessionId of [...this.adapters.keys()]) {
      this.cancelPendingPermissionsForSession(sessionId)
      const adapter = this.adapters.get(sessionId)
      this.adapters.delete(sessionId)
      if (adapter) {
        await adapter.dispose()
      }
    }
  }

  private applyEvent(
    sessionId: string,
    assistantMsg: ChatMessage,
    event: NormalizedChatEvent
  ): void {
    if (event.type === 'session.ready') {
      const current = this.store.getSession(sessionId)
      if (current) {
        const updated: ChatSession = {
          ...current,
          nativeSessionId: event.nativeSessionId,
          model: event.model ?? current.model
        }
        this.store.upsertSession(updated)
        this.emitEvent({ type: 'session.updated', session: updated })
      }
      return
    }

    if (event.type === 'session.usage') {
      assistantMsg.sessionCostUsd = event.costUsd ?? assistantMsg.sessionCostUsd
      assistantMsg.contextTokens = event.contextTokens ?? assistantMsg.contextTokens
      return
    }

    if (event.type === 'usage') {
      assistantMsg.usage = { ...assistantMsg.usage, ...event.usage }
      return
    }

    if (event.type === 'message.delta') {
      assistantMsg.content += event.text
      this.emitEvent({ type: 'message.updated', sessionId, message: { ...assistantMsg } })
      return
    }

    if (event.type === 'thinking.delta') {
      assistantMsg.thinking = (assistantMsg.thinking ?? '') + event.text
      this.emitEvent({ type: 'message.updated', sessionId, message: { ...assistantMsg } })
      return
    }

    if (event.type === 'tool.started') {
      const toolCalls = [...(assistantMsg.toolCalls ?? [])]
      const existing = toolCalls.find((t) => t.id === event.toolCallId)
      if (existing) {
        existing.title = event.title
        existing.input = event.input ?? existing.input
      } else {
        const record: ToolCallRecord = {
          id: event.toolCallId,
          title: event.title,
          kind: event.kind,
          status: 'running',
          input: event.input
        }
        toolCalls.push(record)
      }
      assistantMsg.toolCalls = toolCalls
      this.emitEvent({ type: 'message.updated', sessionId, message: { ...assistantMsg } })
      return
    }

    if (event.type === 'tool.updated') {
      const toolCalls = [...(assistantMsg.toolCalls ?? [])]
      const existing = toolCalls.find((t) => t.id === event.toolCallId)
      if (existing) {
        if (event.title) existing.title = event.title
        existing.status = event.status
        if (event.output !== undefined) existing.output = event.output
      } else {
        toolCalls.push({
          id: event.toolCallId,
          title: event.title ?? 'Tool call',
          status: event.status,
          output: event.output
        })
      }
      assistantMsg.toolCalls = toolCalls
      this.emitEvent({ type: 'message.updated', sessionId, message: { ...assistantMsg } })
      return
    }

    if (event.type === 'turn.error') {
      assistantMsg.error = event.message
      assistantMsg.streaming = false
      this.emitEvent({ type: 'message.updated', sessionId, message: { ...assistantMsg } })
      return
    }

    if (event.type === 'turn.completed') {
      assistantMsg.streaming = false
      this.emitEvent({ type: 'message.updated', sessionId, message: { ...assistantMsg } })
    }
  }

  private finalizeTurn(sessionId: string, assistantMsg: ChatMessage): void {
    assistantMsg.streaming = false
    const messages = this.liveMessages.get(sessionId)
    if (messages) {
      this.store.saveMessages(sessionId, messages)
    }
    this.emitEvent({ type: 'message.updated', sessionId, message: { ...assistantMsg } })

    const current = this.store.getSession(sessionId)
    if (current?.workflowId && messages && (assistantMsg.usage || assistantMsg.sessionCostUsd != null)) {
      const workflow = this.store.getWorkflow(current.workflowId)
      if (workflow) {
        const totals = sumUsage(messages.map(message => message.usage))
        const costUsd = [...messages].reverse().find(message => message.sessionCostUsd != null)?.sessionCostUsd
        const usage = costUsd == null ? totals : { ...totals, costUsd }
        const stages = workflow.stages.map(stage => stage.sessionId === sessionId ? { ...stage, usage } : stage)
        const updated = this.store.upsertWorkflow({ ...workflow, stages })
        this.emitEvent({ type: 'workflow.updated', workflow: updated })
      }
    }
    if (current && current.isRunning) {
      const updated: ChatSession = {
        ...current,
        isRunning: false,
        updatedAt: Date.now()
      }
      this.store.upsertSession(updated)
      this.emitEvent({ type: 'session.updated', session: updated })
    }
  }

  private autoApprovePendingPermissionsForSession(sessionId: string): void {
    for (const [requestId, entry] of [...this.pendingPermissions.entries()]) {
      if (entry.request.sessionId !== sessionId) continue
      this.pendingPermissions.delete(requestId)
      const decision = resolveAutoApproveDecision(entry.request.options)
      this.emitEvent({ type: 'permission.resolved', sessionId, requestId })
      entry.resolve(decision)
    }
  }

  private cancelPendingPermissionsForSession(sessionId: string): void {
    for (const [requestId, entry] of [...this.pendingPermissions.entries()]) {
      if (entry.request.sessionId !== sessionId) continue
      this.pendingPermissions.delete(requestId)
      const denyOption = entry.request.options.find((o) => o.kind === 'deny')
      this.emitEvent({ type: 'permission.resolved', sessionId, requestId })
      entry.resolve({ optionId: denyOption?.id ?? 'deny', kind: 'deny' })
    }
  }
}
