import { create } from 'zustand'
import type {
  ChatMessage,
  ChatSession,
  HarnessId,
  HarnessStatus,
  PendingPermissionRequest,
  PermissionMode,
  Project,
  SessionStreamEvent
} from '@shared/types'

type AppState = {
  initialized: boolean
  theme: 'dark' | 'light'
  projects: Project[]
  sessions: ChatSession[]
  harnesses: HarnessStatus[]
  activeSessionId: string | null
  messagesBySession: Record<string, ChatMessage[]>
  pendingPermissionsBySession: Record<string, PendingPermissionRequest[]>
  errorBanner: string | null

  init: () => Promise<void>
  toggleTheme: () => void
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
  clearError: () => void
  applyStreamEvent: (event: SessionStreamEvent) => void
}

export const useAppStore = create<AppState>((set, get) => ({
  initialized: false,
  theme: 'dark',
  projects: [],
  sessions: [],
  harnesses: [],
  activeSessionId: null,
  messagesBySession: {},
  pendingPermissionsBySession: {},
  errorBanner: null,

  init: async () => {
    const snapshot = await window.api.getSnapshot()
    const firstSessionId = snapshot.sessions[0]?.id ?? null
    set({
      initialized: true,
      projects: snapshot.projects,
      sessions: snapshot.sessions,
      harnesses: snapshot.harnesses,
      activeSessionId: firstSessionId
    })
    if (firstSessionId) {
      await get().selectSession(firstSessionId)
    }
  },

  toggleTheme: () => {
    const next = get().theme === 'dark' ? 'light' : 'dark'
    const root = document.documentElement
    root.classList.toggle('dark', next === 'dark')
    root.classList.toggle('light', next === 'light')
    set({ theme: next })
  },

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
      const nextActive =
        state.activeSessionId && removedSet.has(state.activeSessionId)
          ? (remainingSessions[0]?.id ?? null)
          : state.activeSessionId
      return {
        projects: state.projects.filter((p) => p.id !== projectId),
        sessions: remainingSessions,
        activeSessionId: nextActive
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
      sessions: [session, ...state.sessions.filter((s) => s.id !== session.id)],
      activeSessionId: session.id,
      messagesBySession: {
        ...state.messagesBySession,
        [session.id]: []
      }
    }))
    return session
  },

  selectSession: async (sessionId) => {
    set({ activeSessionId: sessionId, errorBanner: null })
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
  },

  deleteSession: async (sessionId) => {
    await window.api.deleteSession(sessionId)
    set((state) => {
      const remaining = state.sessions.filter((s) => s.id !== sessionId)
      const nextActive =
        state.activeSessionId === sessionId ? (remaining[0]?.id ?? null) : state.activeSessionId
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

  clearError: () => set({ errorBanner: null }),

  applyStreamEvent: (event) => {
    if (event.type === 'session.updated') {
      set((state) => {
        const exists = state.sessions.some((s) => s.id === event.session.id)
        const sessions = exists
          ? state.sessions.map((s) => (s.id === event.session.id ? event.session : s))
          : [event.session, ...state.sessions]
        return { sessions }
      })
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
