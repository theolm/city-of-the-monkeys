import { describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { LocalStore } from '../storage/store'
import { buildStageHandoffPrompt, WorkflowRunner } from './workflow-runner'
import type { SessionManager } from '../harnesses/session-manager'
import type { ChatSession, HarnessId, PermissionMode } from '../../shared/types'

function createMockSessionManager(
  store: LocalStore,
  onRunTurn: (sessionId: string, prompt: string) => Promise<{ content: string; error?: string }>
): SessionManager {
  const messages = new Map<string, Array<{ role: 'assistant' | 'user'; content: string }>>()
  return {
    createSession(
      projectId: string,
      harnessId: HarnessId,
      permissionMode: PermissionMode = 'ask',
      options?: { title?: string; workflowId?: string }
    ): ChatSession {
      const now = Date.now()
      const session: ChatSession = {
        id: `sess-${Math.random().toString(36).slice(2, 8)}`,
        projectId,
        harnessId,
        title: options?.title ?? 'Stage',
        permissionMode,
        workflowId: options?.workflowId,
        isRunning: false,
        createdAt: now,
        updatedAt: now
      }
      store.upsertSession(session)
      return session
    },
    async runTurnAndWait(sessionId: string, prompt: string) {
      const res = await onRunTurn(sessionId, prompt)
      const list = messages.get(sessionId) ?? []
      list.push({ role: 'user', content: prompt })
      if (res.content) list.push({ role: 'assistant', content: res.content })
      messages.set(sessionId, list)
      return res
    },
    getMessages(sessionId: string) {
      return (messages.get(sessionId) ?? []).map((m, i) => ({
        id: `m-${i}`,
        sessionId,
        role: m.role,
        content: m.content,
        createdAt: Date.now()
      }))
    },
    async stopTurn() {},
    async disposeProjectSessions() {}
  } as unknown as SessionManager
}

describe('WorkflowRunner', () => {
  it('pauses at human gate and passes prior stage output to next stage on approval', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cotm-wf-test-'))
    try {
      const store = new LocalStore(dir)
      store.upsertProject({
        id: 'proj-1',
        name: 'demo',
        path: dir,
        isGitRepo: false,
        createdAt: 1,
        updatedAt: 1
      })

      const promptsReceived: string[] = []
      const sessionManager = createMockSessionManager(store, async (_sid, prompt) => {
        promptsReceived.push(prompt)
        if (promptsReceived.length === 1) {
          return { content: 'Plano: alterar arquivo foo.ts' }
        }
        return { content: 'Implementação concluída em foo.ts' }
      })

      const emitEvent = vi.fn()
      const runner = new WorkflowRunner(store, sessionManager, emitEvent)

      const wf = await runner.createWorkflow({
        projectId: 'proj-1',
        goal: 'Adicionar suporte a dark mode',
        autoStart: false,
        stages: [
          {
            id: 's1',
            name: 'Planejar',
            harnessId: 'antigravity',
            permissionMode: 'ask',
            instruction: 'Crie um plano enxuto.',
            gate: 'human',
            includeGitDiff: false
          },
          {
            id: 's2',
            name: 'Implementar',
            harnessId: 'claude',
            permissionMode: 'ask',
            instruction: 'Implemente o plano.',
            gate: 'human',
            includeGitDiff: false
          }
        ]
      })

      await runner.runStage(wf.id, 0)
      const afterStage1 = store.getWorkflow(wf.id)!
      expect(afterStage1.status).toBe('waiting_approval')
      expect(afterStage1.stages[0].status).toBe('waiting_approval')
      expect(afterStage1.stages[0].outputSummary).toBe('Plano: alterar arquivo foo.ts')

      const finishedAt = afterStage1.stages[0].completedAt!
      expect(finishedAt).toBeGreaterThanOrEqual(afterStage1.stages[0].startedAt!)
      const clock = vi.spyOn(Date, 'now').mockReturnValue(finishedAt + 60_000)
      try {
        await runner.approveAndAdvance(wf.id)
        expect(store.getWorkflow(wf.id)?.stages[0].completedAt).toBe(finishedAt)
      } finally {
        clock.mockRestore()
      }
      // Wait a tick for async runStage(1) to finish
      await vi.waitFor(() => {
        expect(store.getWorkflow(wf.id)?.status).toBe('completed')
      })

      const finalWf = store.getWorkflow(wf.id)!
      expect(finalWf.stages[0].status).toBe('completed')
      expect(finalWf.stages[1].status).toBe('completed')
      expect(promptsReceived[1]).toContain('Plano: alterar arquivo foo.ts')
      expect(promptsReceived[1]).toContain('Adicionar suporte a dark mode')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('builds structured handoff prompt with optional git diff', () => {
    const prompt = buildStageHandoffPrompt(
      {
        id: 'wf-1',
        projectId: 'p1',
        title: 'Bugfix',
        goal: 'Corrigir crash no login',
        status: 'running',
        currentStageIndex: 1,
        createdAt: 1,
        updatedAt: 1,
        stages: [
          {
            id: 's1',
            sessionId: 'sess-1',
            name: 'Investigar',
            harnessId: 'antigravity',
            permissionMode: 'ask',
            instruction: 'Achar causa raiz',
            gate: 'auto',
            includeGitDiff: false,
            status: 'completed',
            outputSummary: 'Causa raiz: token nulo em auth.ts'
          },
          {
            id: 's2',
            sessionId: 'sess-2',
            name: 'Revisar',
            harnessId: 'codex',
            permissionMode: 'ask',
            instruction: 'Revisar diff',
            gate: 'human',
            includeGitDiff: true,
            status: 'pending'
          }
        ]
      },
      1,
      '### git diff\n```diff\n+if (!token) return null\n```'
    )

    expect(prompt).toContain('Stage 2 of 2: Revisar')
    expect(prompt).toContain('Corrigir crash no login')
    expect(prompt).toContain('Causa raiz: token nulo em auth.ts')
    expect(prompt).toContain('+if (!token) return null')
  })
})
