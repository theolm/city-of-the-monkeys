import { describe, expect, it } from 'vitest'
import { renderWorkflowMarkdown } from './workflow-export'

describe('renderWorkflowMarkdown', () => {
  it('renders workflow metadata, goal, stage outputs, and diff stats', () => {
    const md = renderWorkflowMarkdown(
      {
        id: 'wf-1',
        projectId: 'p1',
        title: 'Refatorar Login',
        goal: 'Migrar auth para PKCE',
        worktreeBranch: 'wf/refatorar-login',
        status: 'completed',
        currentStageIndex: 1,
        createdAt: Date.UTC(2026, 11, 18, 3, 0, 0),
        updatedAt: Date.UTC(2026, 11, 18, 3, 5, 0),
        stages: [
          {
            id: 's1',
            sessionId: 'sess-1',
            name: 'Planejar',
            harnessId: 'antigravity',
            permissionMode: 'ask',
            instruction: 'Criar plano',
            gate: 'human',
            includeGitDiff: false,
            status: 'completed',
            outputSummary: 'Passo 1: atualizar oauth.ts'
          },
          {
            id: 's2',
            sessionId: 'sess-2',
            name: 'Implementar',
            harnessId: 'claude',
            permissionMode: 'ask',
            instruction: 'Implementar plano',
            gate: 'human',
            includeGitDiff: true,
            status: 'completed',
            diffSummary: { filesChanged: 2, additions: 40, deletions: 10 },
            outputSummary: 'PKCE implementado com testes.'
          }
        ]
      },
      'city-of-the-monkeys'
    )

    expect(md).toContain('# Refatorar Login')
    expect(md).toContain('`wf/refatorar-login`')
    expect(md).toContain('Migrar auth para PKCE')
    expect(md).toContain('### 1. Planejar (`antigravity`)')
    expect(md).toContain('2 arquivo(s), +40 / -10')
    expect(md).toContain('PKCE implementado com testes.')
  })
})
