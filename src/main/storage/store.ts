import { mkdirSync, readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import type { ChatMessage, ChatSession, Project } from '../../shared/types'

type PersistedIndex = {
  version: 1
  projects: Project[]
  sessions: ChatSession[]
}

const EMPTY_INDEX: PersistedIndex = {
  version: 1,
  projects: [],
  sessions: []
}

/**
 * Lightweight local persistence store backed by an atomic JSON index + per-session JSONL/JSON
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

  private loadIndex(): PersistedIndex {
    if (!existsSync(this.indexPath)) {
      return { ...EMPTY_INDEX, projects: [], sessions: [] }
    }
    try {
      const raw = readFileSync(this.indexPath, 'utf-8')
      const parsed = JSON.parse(raw) as Partial<PersistedIndex>
      return {
        version: 1,
        projects: Array.isArray(parsed.projects) ? parsed.projects : [],
        sessions: Array.isArray(parsed.sessions)
          ? parsed.sessions.map((s) => ({ ...s, isRunning: false }))
          : []
      }
    } catch {
      return { ...EMPTY_INDEX, projects: [], sessions: [] }
    }
  }

  private persistIndex(): void {
    const serialized = JSON.stringify(
      {
        version: 1,
        projects: this.index.projects,
        sessions: this.index.sessions.map((s) => ({ ...s, isRunning: false }))
      },
      null,
      2
    )
    writeFileSync(this.indexPath, serialized, 'utf-8')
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
}
