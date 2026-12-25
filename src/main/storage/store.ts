import { renameSync, mkdirSync, readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import type {
  AgentProfile,
  ChatMessage,
  ChatSession,
  HarnessId,
  McpServerConfig,
  Project,
  WorkflowRun,
  WorkflowTemplate
} from '../../shared/types'

export const DEFAULT_AGENTS: AgentProfile[] = [
  {
    id: 'agent-planner',
    name: 'Planner',
    description: 'Explores the codebase and produces a concise technical plan without editing files.',
    harnessId: 'antigravity',
    permissionMode: 'ask',
    systemPrompt:
      'You are a senior software architect. Explore the repository carefully, identify affected files and edge cases, and output a clear, actionable implementation plan. Do not modify files unless explicitly asked.',
    skillIds: [],
    mcpServerIds: [],
    builtIn: true,
    createdAt: 1,
    updatedAt: 1
  },
  {
    id: 'agent-builder',
    name: 'Builder',
    description: 'Implements features and bug fixes with clean, well-typed code and tests.',
    harnessId: 'claude',
    permissionMode: 'ask',
    systemPrompt:
      'You are a pragmatic staff engineer. Implement the requested changes cleanly, follow repository conventions, and verify with typecheck, build, and tests.',
    skillIds: [],
    mcpServerIds: [],
    builtIn: true,
    createdAt: 1,
    updatedAt: 1
  },
  {
    id: 'agent-qa',
    name: 'QA',
    description: 'Validates behavior, hunts regressions, edge cases, and missing test coverage.',
    harnessId: 'antigravity',
    permissionMode: 'ask',
    systemPrompt:
      'You are a thorough QA engineer. Inspect the changes, run relevant test suites, check edge cases, error paths, and regressions, and report a clear pass/fail verdict with reproducible findings.',
    skillIds: [],
    mcpServerIds: [],
    builtIn: true,
    createdAt: 1,
    updatedAt: 1
  },
  {
    id: 'agent-reviewer',
    name: 'Reviewer',
    description: 'Performs critical code review over git diffs focusing on correctness and maintainability.',
    harnessId: 'codex',
    permissionMode: 'ask',
    systemPrompt:
      'You are a meticulous code reviewer. Audit the git diff for bugs, security issues, performance regressions, and architectural drift. Be concise and actionable.',
    skillIds: [],
    mcpServerIds: [],
    builtIn: true,
    createdAt: 1,
    updatedAt: 1
  }
]

export const BUILT_IN_WORKFLOW_TEMPLATES: WorkflowTemplate[] = [
  {
    id: 'tpl-plan-implement-review',
    name: 'Plan → Implement → Review',
    description: 'Plan, implement and review changes in the repository.',
    builtIn: true,
    stages: [
      {
        id: 'stage-plan',
        name: 'Plan',
        harnessId: 'antigravity',
        permissionMode: 'ask',
        instruction:
          'Explore the repository and prepare a technical plan with affected files, risks and validation criteria. Do not edit files yet.',
        gate: 'human',
        includeGitDiff: false
      },
      {
        id: 'stage-implement',
        name: 'Implement',
        harnessId: 'claude',
        permissionMode: 'ask',
        instruction:
          'Implement the approved plan with clean, typed and tested code.',
        gate: 'human',
        includeGitDiff: false
      },
      {
        id: 'stage-review',
        name: 'Review',
        harnessId: 'codex',
        permissionMode: 'ask',
        instruction:
          'Review the Git diff for bugs, regressions, edge cases and missing tests. Give a clear verdict.',
        gate: 'human',
        includeGitDiff: true
      }
    ]
  },
  {
    id: 'tpl-implement-review',
    name: 'Implement → Review',
    description: 'Implement changes and have a second agent review them independently.',
    builtIn: true,
    stages: [
      {
        id: 'stage-build',
        name: 'Implement',
        harnessId: 'antigravity',
        permissionMode: 'ask',
        instruction:
          'Implement the goal in the repository and verify it with builds and tests where applicable.',
        gate: 'auto',
        includeGitDiff: false
      },
      {
        id: 'stage-audit',
        name: 'Review',
        harnessId: 'claude',
        permissionMode: 'ask',
        instruction:
          'Review the previous stage’s diff, identify risks and improvements and verify all requirements.',
        gate: 'human',
        includeGitDiff: true
      }
    ]
  },
  {
    id: 'tpl-investigate-fix-verify',
    name: 'Investigate → Fix → Verify',
    description: 'Diagnose a bug, apply a focused fix and verify the result.',
    builtIn: true,
    stages: [
      {
        id: 'stage-investigate',
        name: 'Investigate',
        harnessId: 'antigravity',
        permissionMode: 'ask',
        instruction:
          'Investigate the root cause without editing files. Provide evidence including files and functions.',
        gate: 'human',
        includeGitDiff: false
      },
      {
        id: 'stage-fix',
        name: 'Fix',
        harnessId: 'codex',
        permissionMode: 'ask',
        instruction:
          'Apply a minimal safe fix for the identified cause and add a regression test.',
        gate: 'auto',
        includeGitDiff: false
      },
      {
        id: 'stage-verify',
        name: 'Verify',
        harnessId: 'antigravity',
        permissionMode: 'ask',
        instruction:
          'Run relevant tests and builds to verify the fix and check for regressions.',
        gate: 'human',
        includeGitDiff: true
      }
    ]
  }
]

type PersistedIndex = {
  version: 3
  projects: Project[]
  sessions: ChatSession[]
  workflows: WorkflowRun[]
  customTemplates: WorkflowTemplate[]
  agents: AgentProfile[]
  mcpServers: McpServerConfig[]
}

const EMPTY_INDEX: PersistedIndex = {
  version: 3,
  projects: [],
  sessions: [],
  workflows: [],
  customTemplates: [],
  agents: [...DEFAULT_AGENTS],
  mcpServers: []
}

/**
 * Lightweight local persistence store backed by an atomic JSON index + per-session JSON
 * message files under Electron's userData directory (zero native C++ dependencies).
 */
export class LocalStore {
  private readonly rootDir: string
  private readonly indexPath: string
  private readonly messagesDir: string
  private index: PersistedIndex

  constructor(rootDir: string) {
    this.rootDir = rootDir
    this.indexPath = join(rootDir, 'index.json')
    this.messagesDir = join(rootDir, 'sessions')
    mkdirSync(this.rootDir, { recursive: true })
    mkdirSync(this.messagesDir, { recursive: true })
    this.index = this.loadIndex()
  }

  readKing(): import('../../shared/king').KingState {
    const path = join(this.rootDir, 'king.json')
    if (existsSync(path)) return JSON.parse(readFileSync(path, 'utf8'))
    return { revision: 0, messages: [], selected: [], busy: false,
      settings: { model: '', instructions: '', skillIds: [] } }
  }

  saveKing(state: import('../../shared/king').KingState): void {
    const path = join(this.rootDir, 'king.json')
    writeFileSync(path + '.tmp', JSON.stringify(state), { mode: 0o600 })
    renameSync(path + '.tmp', path)
  }

  private loadIndex(): PersistedIndex {
    if (!existsSync(this.indexPath)) {
      return {
        version: 3,
        projects: [],
        sessions: [],
        workflows: [],
        customTemplates: [],
        agents: DEFAULT_AGENTS.map((a) => ({ ...a })),
        mcpServers: []
      }
    }
    try {
      const raw = readFileSync(this.indexPath, 'utf-8')
      const parsed = JSON.parse(raw) as Partial<PersistedIndex>
      const agents =
        Array.isArray(parsed.agents) && parsed.agents.length > 0
          ? parsed.agents
          : DEFAULT_AGENTS.map((a) => ({ ...a }))
      return {
        version: 3,
        projects: Array.isArray(parsed.projects) ? parsed.projects : [],
        sessions: Array.isArray(parsed.sessions)
          ? parsed.sessions.map((s) => ({ ...s, isRunning: false }))
          : [],
        workflows: Array.isArray(parsed.workflows)
          ? parsed.workflows.map((w) => ({
              ...w,
              status: w.status === 'running' ? 'failed' : w.status,
              stages: w.stages.map((st) => ({
                ...st,
                status: st.status === 'running' ? 'failed' : st.status
              }))
            }))
          : [],
        customTemplates: Array.isArray(parsed.customTemplates) ? parsed.customTemplates : [],
        agents,
        mcpServers: Array.isArray(parsed.mcpServers) ? parsed.mcpServers : []
      }
    } catch {
      return {
        ...EMPTY_INDEX,
        projects: [],
        sessions: [],
        workflows: [],
        customTemplates: [],
        agents: DEFAULT_AGENTS.map((a) => ({ ...a })),
        mcpServers: []
      }
    }
  }

  private persistIndex(): void {
    const serialized = JSON.stringify(
      {
        version: 3,
        projects: this.index.projects,
        sessions: this.index.sessions.map((s) => ({ ...s, isRunning: false })),
        workflows: this.index.workflows,
        customTemplates: this.index.customTemplates,
        agents: this.index.agents,
        mcpServers: this.index.mcpServers
      },
      null,
      2
    )
    writeFileSync(this.indexPath + '.tmp', serialized, 'utf-8')
    renameSync(this.indexPath + '.tmp', this.indexPath)
  }

  private messagesFile(sessionId: string): string {
    return join(this.messagesDir, `${sessionId}.json`)
  }

  listProjects(): Project[] {
    return [...this.index.projects].sort((a, b) => b.updatedAt - a.updatedAt)
  }

  getProject(id: string): Project | undefined {
    return this.index.projects.find((p) => p.id === id)
  }

  getProjectByPath(path: string): Project | undefined {
    return this.index.projects.find((p) => p.path === path)
  }

  upsertProject(project: Project): Project {
    const existingIdx = this.index.projects.findIndex((p) => p.id === project.id)
    if (existingIdx >= 0) {
      this.index.projects[existingIdx] = project
    } else {
      this.index.projects.push(project)
    }
    this.persistIndex()
    return project
  }

  removeProject(projectId: string): string[] {
    const removedSessionIds = this.index.sessions
      .filter((s) => s.projectId === projectId)
      .map((s) => s.id)
    this.index.projects = this.index.projects.filter((p) => p.id !== projectId)
    this.index.sessions = this.index.sessions.filter((s) => s.projectId !== projectId)
    this.index.workflows = this.index.workflows.filter((w) => w.projectId !== projectId)
    for (const sessionId of removedSessionIds) {
      const file = this.messagesFile(sessionId)
      if (existsSync(file)) {
        try {
          unlinkSync(file)
        } catch {
          // ignore cleanup failure
        }
      }
    }
    this.persistIndex()
    return removedSessionIds
  }

  listSessions(): ChatSession[] {
    return [...this.index.sessions].sort((a, b) => b.updatedAt - a.updatedAt)
  }

  getSession(sessionId: string): ChatSession | undefined {
    return this.index.sessions.find((s) => s.id === sessionId)
  }

  upsertSession(session: ChatSession): ChatSession {
    const idx = this.index.sessions.findIndex((s) => s.id === session.id)
    if (idx >= 0) {
      this.index.sessions[idx] = session
    } else {
      this.index.sessions.push(session)
    }
    this.persistIndex()
    return session
  }

  removeSession(sessionId: string): void {
    this.index.sessions = this.index.sessions.filter((s) => s.id !== sessionId)
    const file = this.messagesFile(sessionId)
    if (existsSync(file)) {
      try {
        unlinkSync(file)
      } catch {
        // ignore
      }
    }
    this.persistIndex()
  }

  getMessages(sessionId: string): ChatMessage[] {
    const file = this.messagesFile(sessionId)
    if (!existsSync(file)) {
      return []
    }
    try {
      const raw = readFileSync(file, 'utf-8')
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed)
        ? (parsed as ChatMessage[]).map((m) => ({ ...m, streaming: false }))
        : []
    } catch {
      return []
    }
  }

  saveMessages(sessionId: string, messages: ChatMessage[]): void {
    const sanitized = messages.map((m) => ({ ...m, streaming: false }))
    writeFileSync(this.messagesFile(sessionId), JSON.stringify(sanitized, null, 2), 'utf-8')
  }

  listWorkflows(): WorkflowRun[] {
    return [...this.index.workflows].sort((a, b) => b.updatedAt - a.updatedAt)
  }

  getWorkflow(workflowId: string): WorkflowRun | undefined {
    return this.index.workflows.find((w) => w.id === workflowId)
  }

  upsertWorkflow(workflow: WorkflowRun): WorkflowRun {
    const idx = this.index.workflows.findIndex((w) => w.id === workflow.id)
    if (idx >= 0) {
      this.index.workflows[idx] = workflow
    } else {
      this.index.workflows.push(workflow)
    }
    this.persistIndex()
    return workflow
  }

  removeWorkflow(workflowId: string): string[] {
    const wf = this.getWorkflow(workflowId)
    const sessionIds = wf ? wf.stages.map((s) => s.sessionId) : []
    this.index.workflows = this.index.workflows.filter((w) => w.id !== workflowId)
    for (const sessionId of sessionIds) {
      this.removeSession(sessionId)
    }
    this.persistIndex()
    return sessionIds
  }

  listWorkflowTemplates(installedHarnesses?: HarnessId[]): WorkflowTemplate[] {
    const installedSet =
      installedHarnesses && installedHarnesses.length > 0 ? new Set(installedHarnesses) : null
    const fallbackHarness = installedHarnesses?.[0]

    const builtIns = BUILT_IN_WORKFLOW_TEMPLATES.map((tpl) => {
      if (!installedSet || !fallbackHarness) return tpl
      return {
        ...tpl,
        stages: tpl.stages.map((st) => ({
          ...st,
          harnessId: installedSet.has(st.harnessId) ? st.harnessId : fallbackHarness
        }))
      }
    })

    return [...builtIns, ...this.index.customTemplates]
  }

  saveCatalog(agents: AgentProfile[], templates: WorkflowTemplate[]): void {
    const previous = this.index
    const merge = <T extends {id:string}>(current:T[], updates:T[]) =>
      [...new Map([...current,...updates].map(item=>[item.id,item])).values()]
    this.index = {
      ...previous,
      agents: merge(previous.agents,agents),
      customTemplates: merge(previous.customTemplates,templates)
    }
    try {
      this.persistIndex()
    } catch (error) {
      this.index = previous
      throw error
    }
  }

  saveWorkflowTemplate(template: WorkflowTemplate): WorkflowTemplate {
    const clean: WorkflowTemplate = { ...template, builtIn: false }
    const idx = this.index.customTemplates.findIndex((t) => t.id === clean.id)
    if (idx >= 0) {
      this.index.customTemplates[idx] = clean
    } else {
      this.index.customTemplates.push(clean)
    }
    this.persistIndex()
    return clean
  }

  deleteWorkflowTemplate(templateId: string): void {
    this.index.customTemplates = this.index.customTemplates.filter((t) => t.id !== templateId)
    this.persistIndex()
  }

  listAgents(): AgentProfile[] {
    return [...this.index.agents].sort((a, b) => a.name.localeCompare(b.name))
  }

  /**
   * Ensures built-in starter agents default to harnesses actually installed on the machine
   * without touching user-created custom agents.
   */
  reconcileBuiltInAgentHarnesses(installedHarnesses: HarnessId[]): void {
    if (installedHarnesses.length === 0) return
    const installedSet = new Set(installedHarnesses)
    const fallback = installedHarnesses[0]
    let changed = false

    this.index.agents = this.index.agents.map((agent) => {
      if (!agent.builtIn || installedSet.has(agent.harnessId)) {
        return agent
      }
      changed = true
      return { ...agent, harnessId: fallback }
    })

    if (changed) {
      this.persistIndex()
    }
  }

  getAgent(agentId: string): AgentProfile | undefined {
    return this.index.agents.find((a) => a.id === agentId)
  }

  saveAgent(agent: AgentProfile): AgentProfile {
    const idx = this.index.agents.findIndex((a) => a.id === agent.id)
    if (idx >= 0) {
      this.index.agents[idx] = agent
    } else {
      this.index.agents.push(agent)
    }
    this.persistIndex()
    return agent
  }

  deleteAgent(agentId: string): void {
    this.index.agents = this.index.agents.filter((a) => a.id !== agentId)
    this.persistIndex()
  }

  listMcpServers(): McpServerConfig[] {
    return [...this.index.mcpServers].sort((a, b) => a.name.localeCompare(b.name))
  }

  saveMcpServer(server: McpServerConfig): McpServerConfig {
    const idx = this.index.mcpServers.findIndex((s) => s.id === server.id)
    if (idx >= 0) {
      this.index.mcpServers[idx] = server
    } else {
      this.index.mcpServers.push(server)
    }
    this.persistIndex()
    return server
  }

  deleteMcpServer(serverId: string): void {
    this.index.mcpServers = this.index.mcpServers.filter((s) => s.id !== serverId)
    // Also unlink deleted server from any agents referencing it
    this.index.agents = this.index.agents.map((a) => ({
      ...a,
      mcpServerIds: a.mcpServerIds.filter((id) => id !== serverId)
    }))
    this.persistIndex()
  }
}
