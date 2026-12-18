import { mkdirSync, readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import type {
  ChatMessage,
  ChatSession,
  Project,
  WorkflowRun,
  WorkflowTemplate
} from '../../shared/types'

export const BUILT_IN_WORKFLOW_TEMPLATES: WorkflowTemplate[] = [
  {
    id: 'tpl-plan-implement-review',
    name: 'Planejar → Implementar → Revisar',
    description: 'Analisa o repositório e propõe um plano, implementa as mudanças e faz revisão final.',
    builtIn: true,
    stages: [
      {
        id: 'stage-plan',
        name: 'Planejar',
        harnessId: 'antigravity',
        permissionMode: 'ask',
        instruction:
          'Explore o repositório e produza um plano técnico claro e objetivo (arquivos a alterar, riscos e critérios de validação). Não modifique arquivos ainda.',
        gate: 'human',
        includeGitDiff: false
      },
      {
        id: 'stage-implement',
        name: 'Implementar',
        harnessId: 'claude',
        permissionMode: 'ask',
        instruction:
          'Siga o plano aprovado da etapa anterior para implementar a solução com código limpo, tipado e testado.',
        gate: 'human',
        includeGitDiff: false
      },
      {
        id: 'stage-review',
        name: 'Revisar',
        harnessId: 'codex',
        permissionMode: 'ask',
        instruction:
          'Revise o git diff produzido, procure bugs, regressões, problemas de edge cases ou testes faltando e reporte um veredito claro.',
        gate: 'human',
        includeGitDiff: true
      }
    ]
  },
  {
    id: 'tpl-implement-review',
    name: 'Implementar → Revisar',
    description: 'Fluxo rápido em 2 etapas: um agente implementa e outro faz code review independente.',
    builtIn: true,
    stages: [
      {
        id: 'stage-build',
        name: 'Implementar',
        harnessId: 'antigravity',
        permissionMode: 'ask',
        instruction:
          'Implemente o objetivo descrito no repositório, validando com build e testes quando aplicável.',
        gate: 'auto',
        includeGitDiff: false
      },
      {
        id: 'stage-audit',
        name: 'Revisar',
        harnessId: 'claude',
        permissionMode: 'ask',
        instruction:
          'Faça uma revisão crítica do diff gerado na etapa anterior apontando riscos, melhorias e verificando se todos os requisitos foram atendidos.',
        gate: 'human',
        includeGitDiff: true
      }
    ]
  },
  {
    id: 'tpl-investigate-fix-verify',
    name: 'Investigar → Corrigir → Verificar',
    description: 'Pipeline focado em diagnóstico de bugs, correção cirúrgica e verificação final.',
    builtIn: true,
    stages: [
      {
        id: 'stage-investigate',
        name: 'Investigar',
        harnessId: 'antigravity',
        permissionMode: 'ask',
        instruction:
          'Investigue a causa raiz do problema sem alterar arquivos. Liste evidências exatas (arquivos, funções e motivo).',
        gate: 'human',
        includeGitDiff: false
      },
      {
        id: 'stage-fix',
        name: 'Corrigir',
        harnessId: 'codex',
        permissionMode: 'ask',
        instruction:
          'Aplique a correção mínima e segura com base na causa raiz identificada e adicione um teste que reproduza o bug.',
        gate: 'auto',
        includeGitDiff: false
      },
      {
        id: 'stage-verify',
        name: 'Verificar',
        harnessId: 'antigravity',
        permissionMode: 'ask',
        instruction:
          'Valide a correção rodando os testes/build relevantes e confirme que não houve regressões.',
        gate: 'human',
        includeGitDiff: true
      }
    ]
  }
]

type PersistedIndex = {
  version: 2
  projects: Project[]
  sessions: ChatSession[]
  workflows: WorkflowRun[]
  customTemplates: WorkflowTemplate[]
}

const EMPTY_INDEX: PersistedIndex = {
  version: 2,
  projects: [],
  sessions: [],
  workflows: [],
  customTemplates: []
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

  private loadIndex(): PersistedIndex {
    if (!existsSync(this.indexPath)) {
      return {
        version: 2,
        projects: [],
        sessions: [],
        workflows: [],
        customTemplates: []
      }
    }
    try {
      const raw = readFileSync(this.indexPath, 'utf-8')
      const parsed = JSON.parse(raw) as Partial<PersistedIndex>
      return {
        version: 2,
        projects: Array.isArray(parsed.projects) ? parsed.projects : [],
        sessions: Array.isArray(parsed.sessions)
          ? parsed.sessions.map((s) => ({ ...s, isRunning: false }))
          : [],
        workflows: Array.isArray(parsed.workflows)
          ? parsed.workflows.map((w) => ({
              ...w,
              status: w.status === 'running' ? 'waiting_approval' : w.status,
              stages: w.stages.map((st) => ({
                ...st,
                status: st.status === 'running' ? 'failed' : st.status
              }))
            }))
          : [],
        customTemplates: Array.isArray(parsed.customTemplates) ? parsed.customTemplates : []
      }
    } catch {
      return { ...EMPTY_INDEX, projects: [], sessions: [], workflows: [], customTemplates: [] }
    }
  }

  private persistIndex(): void {
    const serialized = JSON.stringify(
      {
        version: 2,
        projects: this.index.projects,
        sessions: this.index.sessions.map((s) => ({ ...s, isRunning: false })),
        workflows: this.index.workflows,
        customTemplates: this.index.customTemplates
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

  listWorkflowTemplates(): WorkflowTemplate[] {
    return [...BUILT_IN_WORKFLOW_TEMPLATES, ...this.index.customTemplates]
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
}
