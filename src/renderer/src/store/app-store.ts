import { create } from 'zustand'
import {
  applyThemeToDocument,
  loadStoredColorScheme,
  loadStoredThemeMode,
  resolveThemeMode,
  type ColorSchemeId,
  type ResolvedTheme,
  type ThemeMode
} from '@/lib/themes'
import type {
  AgentProfile,
  ChatMessage,
  ChatSession,
  CreateWorkflowInput,
  HarnessId,
  HarnessStatus,
  McpServerConfig,
  PendingPermissionRequest,
  PermissionMode,
  Project,
  SessionStreamEvent,
  SkillSummary,
  WorkflowRun,
  WorkflowTemplate
} from '@shared/types'

export type MainView = 'workspace' | 'agents' | 'mcps' | 'templates' | 'settings'

type AppState = {
  initialized: boolean
  theme: ResolvedTheme
  themeMode: ThemeMode
  colorScheme: ColorSchemeId
  sidebarCollapsed: boolean
  activeView: MainView
  projects: Project[]
  sessions: ChatSession[]
  workflows: WorkflowRun[]
  workflowTemplates: WorkflowTemplate[]
  agents: AgentProfile[]
  mcpServers: McpServerConfig[]
  skills: SkillSummary[]
  harnesses: HarnessStatus[]
  activeSessionId: string | null
  activeWorkflowId: string | null
  activeWorkflowStageIndex: number
  workflowModalProjectId: string | null
  changesPanelOpen: boolean
  changesRefreshToken: number
  changesFocusFile: string | null
  composerDraftInjection: { id: number; text: string } | null
  messagesBySession: Record<string, ChatMessage[]>
  pendingPermissionsBySession: Record<string, PendingPermissionRequest[]>
  errorBanner: string | null

  init: () => Promise<void>
  setActiveView: (view: MainView) => void
  setThemeMode: (mode: ThemeMode) => void
  setColorScheme: (scheme: ColorSchemeId) => void
  syncSystemTheme: () => void
  toggleTheme: () => void
  toggleSidebar: () => void
  refreshHarnesses: () => Promise<void>
  pickAndAddProject: () => Promise<Project | null>
  removeProject: (projectId: string) => Promise<void>
  refreshProjectGit: (projectId: string) => Promise<void>
  createSession: (projectId: string, harnessId: HarnessId) => Promise<ChatSession>
  selectSession: (sessionId: string) => Promise<void>
  deleteSession: (sessionId: string) => Promise<void>
  setPermissionMode: (sessionId: string, mode: PermissionMode) => Promise<void>
  sendMessage: (sessionId: string, text: string) => Promise<void>
  stopTurn: (sessionId: string) => Promise<void>
  respondPermission: (requestId: string, optionId: string) => Promise<void>

  openWorkflowModal: (projectId: string) => void
  closeWorkflowModal: () => void
  createWorkflow: (input: CreateWorkflowInput) => Promise<WorkflowRun>
  selectWorkflow: (workflowId: string, stageIndex?: number) => Promise<void>
  selectWorkflowStage: (stageIndex: number) => Promise<void>
  runWorkflowStage: (workflowId: string, stageIndex: number) => Promise<void>
  approveAndAdvanceWorkflow: (workflowId: string) => Promise<void>
  stopWorkflow: (workflowId: string) => Promise<void>
  deleteWorkflow: (workflowId: string) => Promise<void>
  saveWorkflowTemplate: (template: WorkflowTemplate) => Promise<void>
  deleteWorkflowTemplate: (templateId: string) => Promise<void>
  saveAgent: (agent: AgentProfile) => Promise<AgentProfile>
  deleteAgent: (agentId: string) => Promise<void>
  saveMcpServer: (server: McpServerConfig) => Promise<McpServerConfig>
  deleteMcpServer: (serverId: string) => Promise<void>
  refreshSkills: (projectId?: string) => Promise<void>
  toggleChangesPanel: () => void
  openChangesForFile: (filePath: string) => void
  clearChangesFocusFile: () => void
  injectComposerDraft: (text: string) => void

  clearError: () => void
  applyStreamEvent: (event: SessionStreamEvent) => void
}

async function loadSessionData(
  sessionId: string,
  set: (fn: (state: AppState) => Partial<AppState>) => void
): Promise<void> {
  const [messages, pending] = await Promise.all([
    window.api.getMessages(sessionId),
    window.api.getPendingPermissions(sessionId)
  ])
  set((state) => ({
    messagesBySession: { ...state.messagesBySession, [sessionId]: messages },
    pendingPermissionsBySession: {
      ...state.pendingPermissionsBySession,
      [sessionId]: pending
    }
  }))
}

const initialThemeMode = loadStoredThemeMode()
const initialColorScheme = loadStoredColorScheme()
const initialResolvedTheme = resolveThemeMode(initialThemeMode)

export const useAppStore = create<AppState>((set, get) => ({
  initialized: false,
  theme: initialResolvedTheme,
  themeMode: initialThemeMode,
  colorScheme: initialColorScheme,
  sidebarCollapsed: false,
  activeView: 'workspace',
  projects: [],
  sessions: [],
  workflows: [],
  workflowTemplates: [],
  agents: [],
  mcpServers: [],
  skills: [],
  harnesses: [],
  activeSessionId: null,
  activeWorkflowId: null,
  activeWorkflowStageIndex: 0,
  workflowModalProjectId: null,
  changesPanelOpen: false,
  changesRefreshToken: 0,
  changesFocusFile: null,
  composerDraftInjection: null,
  messagesBySession: {},
  pendingPermissionsBySession: {},
  errorBanner: null,

  init: async () => {
    const snapshot = await window.api.getSnapshot()
    const standaloneSessions = snapshot.sessions.filter((s) => !s.workflowId)
    const firstWorkflow = snapshot.workflows[0] ?? null
    const firstSession = standaloneSessions[0] ?? null

    set({
      initialized: true,
      projects: snapshot.projects,
      sessions: snapshot.sessions,
      workflows: snapshot.workflows,
      workflowTemplates: snapshot.workflowTemplates,
      agents: snapshot.agents,
      mcpServers: snapshot.mcpServers,
      skills: snapshot.skills,
      harnesses: snapshot.harnesses
    })

    if (firstWorkflow) {
      await get().selectWorkflow(firstWorkflow.id)
    } else if (firstSession) {
      await get().selectSession(firstSession.id)
    }
  },

  setActiveView: (view) => set({ activeView: view }),

  setThemeMode: (mode) => {
    const resolved = applyThemeToDocument(mode, get().colorScheme)
    set({ themeMode: mode, theme: resolved })
  },

  setColorScheme: (scheme) => {
    const resolved = applyThemeToDocument(get().themeMode, scheme)
    set({ colorScheme: scheme, theme: resolved })
  },

  syncSystemTheme: () => {
    if (get().themeMode !== 'system') return
    const resolved = applyThemeToDocument('system', get().colorScheme)
    set({ theme: resolved })
  },

  toggleTheme: () => {
    const next: ThemeMode = get().theme === 'dark' ? 'light' : 'dark'
    const resolved = applyThemeToDocument(next, get().colorScheme)
    set({ themeMode: next, theme: resolved })
  },

  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),

  refreshHarnesses: async () => {
    const harnesses = await window.api.refreshHarnesses()
    set({ harnesses })
  },

  pickAndAddProject: async () => {
    try {
      const project = await window.api.pickAndAddProject()
      if (!project) return null
      set((state) => {
        const exists = state.projects.some((p) => p.id === project.id)
        const projects = exists
          ? state.projects.map((p) => (p.id === project.id ? project : p))
          : [project, ...state.projects]
        return { projects }
      })
      return project
    } catch (error) {
      set({ errorBanner: error instanceof Error ? error.message : String(error) })
      return null
    }
  },

  removeProject: async (projectId) => {
    const { removedSessionIds } = await window.api.removeProject(projectId)
    set((state) => {
      const removedSet = new Set(removedSessionIds)
      const remainingSessions = state.sessions.filter((s) => !removedSet.has(s.id))
      const remainingWorkflows = state.workflows.filter((w) => w.projectId !== projectId)
      const nextActiveWorkflow =
        state.activeWorkflowId && !remainingWorkflows.some((w) => w.id === state.activeWorkflowId)
          ? null
          : state.activeWorkflowId
      const nextActiveSession =
        state.activeSessionId && removedSet.has(state.activeSessionId)
          ? null
          : state.activeSessionId
      return {
        projects: state.projects.filter((p) => p.id !== projectId),
        sessions: remainingSessions,
        workflows: remainingWorkflows,
        activeWorkflowId: nextActiveWorkflow,
        activeSessionId: nextActiveSession
      }
    })
  },

  refreshProjectGit: async (projectId) => {
    const updated = await window.api.refreshProjectGit(projectId)
    if (!updated) return
    set((state) => ({
      projects: state.projects.map((p) => (p.id === updated.id ? updated : p))
    }))
  },

  createSession: async (projectId, harnessId) => {
    const session = await window.api.createSession(projectId, harnessId, 'ask')
    set((state) => ({
      activeView: 'workspace',
      sessions: [session, ...state.sessions.filter((s) => s.id !== session.id)],
      activeSessionId: session.id,
      activeWorkflowId: null,
      messagesBySession: {
        ...state.messagesBySession,
        [session.id]: []
      }
    }))
    return session
  },

  selectSession: async (sessionId) => {
    set({
      activeView: 'workspace',
      activeSessionId: sessionId,
      activeWorkflowId: null,
      errorBanner: null
    })
    await loadSessionData(sessionId, set)
  },

  deleteSession: async (sessionId) => {
    await window.api.deleteSession(sessionId)
    set((state) => {
      const remaining = state.sessions.filter((s) => s.id !== sessionId)
      const standalone = remaining.filter((s) => !s.workflowId)
      const nextActive =
        state.activeSessionId === sessionId ? (standalone[0]?.id ?? null) : state.activeSessionId
      return {
        sessions: remaining,
        activeSessionId: nextActive
      }
    })
  },

  setPermissionMode: async (sessionId, mode) => {
    const updated = await window.api.setPermissionMode(sessionId, mode)
    if (!updated) return
    set((state) => ({
      sessions: state.sessions.map((s) => (s.id === updated.id ? updated : s))
    }))
  },

  sendMessage: async (sessionId, text) => {
    set({ errorBanner: null })
    try {
      await window.api.sendMessage(sessionId, text)
    } catch (error) {
      set({ errorBanner: error instanceof Error ? error.message : String(error) })
    }
  },

  stopTurn: async (sessionId) => {
    await window.api.stopTurn(sessionId)
  },

  respondPermission: async (requestId, optionId) => {
    await window.api.respondPermission(requestId, optionId)
  },

  openWorkflowModal: (projectId) => set({ workflowModalProjectId: projectId }),
  closeWorkflowModal: () => set({ workflowModalProjectId: null }),

  createWorkflow: async (input) => {
    const workflow = await window.api.createWorkflow(input)
    set((state) => ({
      activeView: 'workspace',
      workflows: [workflow, ...state.workflows.filter((w) => w.id !== workflow.id)],
      activeWorkflowId: workflow.id,
      activeWorkflowStageIndex: 0,
      activeSessionId: null,
      workflowModalProjectId: null
    }))
    const firstStageSessionId = workflow.stages[0]?.sessionId
    if (firstStageSessionId) {
      await loadSessionData(firstStageSessionId, set)
    }
    return workflow
  },

  selectWorkflow: async (workflowId, stageIndex) => {
    const wf = get().workflows.find((w) => w.id === workflowId)
    if (!wf) return
    const targetIdx = stageIndex ?? wf.currentStageIndex
    set({
      activeView: 'workspace',
      activeWorkflowId: workflowId,
      activeWorkflowStageIndex: targetIdx,
      activeSessionId: null,
      errorBanner: null
    })
    const stageSessionId = wf.stages[targetIdx]?.sessionId
    if (stageSessionId) {
      await loadSessionData(stageSessionId, set)
    }
  },

  selectWorkflowStage: async (stageIndex) => {
    const wfId = get().activeWorkflowId
    if (!wfId) return
    const wf = get().workflows.find((w) => w.id === wfId)
    if (!wf || !wf.stages[stageIndex]) return
    set({ activeWorkflowStageIndex: stageIndex })
    await loadSessionData(wf.stages[stageIndex].sessionId, set)
  },

  runWorkflowStage: async (workflowId, stageIndex) => {
    set({ errorBanner: null })
    try {
      await window.api.runWorkflowStage(workflowId, stageIndex)
    } catch (error) {
      set({ errorBanner: error instanceof Error ? error.message : String(error) })
    }
  },

  approveAndAdvanceWorkflow: async (workflowId) => {
    set({ errorBanner: null })
    try {
      await window.api.approveAndAdvanceWorkflow(workflowId)
    } catch (error) {
      set({ errorBanner: error instanceof Error ? error.message : String(error) })
    }
  },

  stopWorkflow: async (workflowId) => {
    await window.api.stopWorkflow(workflowId)
  },

  deleteWorkflow: async (workflowId) => {
    await window.api.deleteWorkflow(workflowId)
    set((state) => {
      const remaining = state.workflows.filter((w) => w.id !== workflowId)
      const nextActive =
        state.activeWorkflowId === workflowId ? (remaining[0]?.id ?? null) : state.activeWorkflowId
      return {
        workflows: remaining,
        activeWorkflowId: nextActive,
        activeWorkflowStageIndex: 0
      }
    })
  },

  saveWorkflowTemplate: async (template) => {
    const saved = await window.api.saveWorkflowTemplate(template)
    set((state) => {
      const exists = state.workflowTemplates.some((t) => t.id === saved.id)
      const workflowTemplates = exists
        ? state.workflowTemplates.map((t) => (t.id === saved.id ? saved : t))
        : [...state.workflowTemplates, saved]
      return { workflowTemplates }
    })
  },

  deleteWorkflowTemplate: async (templateId) => {
    const workflowTemplates = await window.api.deleteWorkflowTemplate(templateId)
    set({ workflowTemplates })
  },

  saveAgent: async (agent) => {
    const saved = await window.api.saveAgent(agent)
    set((state) => {
      const exists = state.agents.some((a) => a.id === saved.id)
      const agents = exists
        ? state.agents.map((a) => (a.id === saved.id ? saved : a))
        : [...state.agents, saved]
      return { agents: agents.sort((a, b) => a.name.localeCompare(b.name)) }
    })
    return saved
  },

  deleteAgent: async (agentId) => {
    const agents = await window.api.deleteAgent(agentId)
    set({ agents })
  },

  saveMcpServer: async (server) => {
    const saved = await window.api.saveMcpServer(server)
    set((state) => {
      const exists = state.mcpServers.some((s) => s.id === saved.id)
      const mcpServers = exists
        ? state.mcpServers.map((s) => (s.id === saved.id ? saved : s))
        : [...state.mcpServers, saved]
      return { mcpServers: mcpServers.sort((a, b) => a.name.localeCompare(b.name)) }
    })
    return saved
  },

  deleteMcpServer: async (serverId) => {
    const res = await window.api.deleteMcpServer(serverId)
    set({ mcpServers: res.mcpServers, agents: res.agents })
  },

  refreshSkills: async (projectId) => {
    const skills = await window.api.listSkills(projectId)
    set({ skills })
  },

  toggleChangesPanel: () => set((state) => ({ changesPanelOpen: !state.changesPanelOpen })),

  openChangesForFile: (filePath) =>
    set((state) => ({
      changesPanelOpen: true,
      changesFocusFile: filePath,
      changesRefreshToken: state.changesRefreshToken + 1
    })),

  clearChangesFocusFile: () => set({ changesFocusFile: null }),

  injectComposerDraft: (text) =>
    set({ composerDraftInjection: { id: Date.now(), text } }),

  clearError: () => set({ errorBanner: null }),

  applyStreamEvent: (event) => {
    if (event.type === 'session.updated') {
      const prev = get().sessions.find((s) => s.id === event.session.id)
      const finishedTurn = Boolean(prev?.isRunning && !event.session.isRunning)
      set((state) => {
        const exists = state.sessions.some((s) => s.id === event.session.id)
        const sessions = exists
          ? state.sessions.map((s) => (s.id === event.session.id ? event.session : s))
          : [event.session, ...state.sessions]
        return {
          sessions,
          ...(finishedTurn ? { changesRefreshToken: state.changesRefreshToken + 1 } : {})
        }
      })
      return
    }

    if (event.type === 'workflow.updated') {
      const prev = get().workflows.find((w) => w.id === event.workflow.id)
      const isViewingThisWorkflow = get().activeWorkflowId === event.workflow.id
      const stageAdvanced =
        isViewingThisWorkflow &&
        prev !== undefined &&
        prev.currentStageIndex !== event.workflow.currentStageIndex

      set((state) => {
        const exists = state.workflows.some((w) => w.id === event.workflow.id)
        const workflows = exists
          ? state.workflows.map((w) => (w.id === event.workflow.id ? event.workflow : w))
          : [event.workflow, ...state.workflows]
        return {
          workflows,
          ...(stageAdvanced
            ? { activeWorkflowStageIndex: event.workflow.currentStageIndex }
            : {})
        }
      })

      if (stageAdvanced) {
        const nextStageSessionId =
          event.workflow.stages[event.workflow.currentStageIndex]?.sessionId
        if (nextStageSessionId) {
          void loadSessionData(nextStageSessionId, set)
        }
      }
      return
    }

    if (event.type === 'workflow.deleted') {
      set((state) => ({
        workflows: state.workflows.filter((w) => w.id !== event.workflowId),
        activeWorkflowId:
          state.activeWorkflowId === event.workflowId ? null : state.activeWorkflowId
      }))
      return
    }

    if (event.type === 'message.created') {
      set((state) => {
        const list = state.messagesBySession[event.sessionId] ?? []
        if (list.some((m) => m.id === event.message.id)) return state
        return {
          messagesBySession: {
            ...state.messagesBySession,
            [event.sessionId]: [...list, event.message]
          }
        }
      })
      return
    }

    if (event.type === 'message.updated') {
      set((state) => {
        const list = state.messagesBySession[event.sessionId] ?? []
        const exists = list.some((m) => m.id === event.message.id)
        const nextList = exists
          ? list.map((m) => (m.id === event.message.id ? event.message : m))
          : [...list, event.message]
        return {
          messagesBySession: {
            ...state.messagesBySession,
            [event.sessionId]: nextList
          }
        }
      })
      return
    }

    if (event.type === 'permission.requested') {
      const { sessionId } = event.request
      set((state) => {
        const current = state.pendingPermissionsBySession[sessionId] ?? []
        return {
          pendingPermissionsBySession: {
            ...state.pendingPermissionsBySession,
            [sessionId]: [...current, event.request]
          }
        }
      })
      return
    }

    if (event.type === 'permission.resolved') {
      set((state) => {
        const current = state.pendingPermissionsBySession[event.sessionId] ?? []
        return {
          pendingPermissionsBySession: {
            ...state.pendingPermissionsBySession,
            [event.sessionId]: current.filter((r) => r.requestId !== event.requestId)
          }
        }
      })
    }
  }
}))
