import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { LocalStore } from './store'

describe('LocalStore', () => {
  it('persists projects, sessions, and messages and cascades project removal', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cotm-store-test-'))
    try {
      const store = new LocalStore(dir)
      const now = Date.now()
      store.upsertProject({
        id: 'proj-1',
        name: 'my-repo',
        path: '/tmp/my-repo',
        isGitRepo: true,
        gitBranch: 'main',
        createdAt: now,
        updatedAt: now
      })

      store.upsertSession({
        id: 'sess-1',
        projectId: 'proj-1',
        harnessId: 'antigravity',
        title: 'Test chat',
        permissionMode: 'ask',
        isRunning: true,
        createdAt: now,
        updatedAt: now
      })

      store.saveMessages('sess-1', [
        {
          id: 'msg-1',
          sessionId: 'sess-1',
          role: 'user',
          content: 'Oi',
          createdAt: now
        }
      ])

      // Reload from disk to verify persistence & running state reset
      const reloaded = new LocalStore(dir)
      expect(reloaded.listProjects()).toHaveLength(1)
      expect(reloaded.listSessions()[0]?.isRunning).toBe(false)
      expect(reloaded.getMessages('sess-1')[0]?.content).toBe('Oi')

      const removed = reloaded.removeProject('proj-1')
      expect(removed).toEqual(['sess-1'])
      expect(reloaded.listProjects()).toHaveLength(0)
      expect(reloaded.listSessions()).toHaveLength(0)
      expect(reloaded.getMessages('sess-1')).toEqual([])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('persists agents and MCP servers and unlinks deleted MCP servers from agents', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cotm-agent-store-test-'))
    try {
      const store = new LocalStore(dir)
      expect(store.listAgents().length).toBeGreaterThanOrEqual(4)

      store.saveMcpServer({
        id: 'mcp-playwright',
        name: 'playwright',
        transport: 'stdio',
        command: 'npx',
        args: ['-y', '@playwright/mcp@latest'],
        enabled: true
      })

      store.saveAgent({
        id: 'agent-custom-qa',
        name: 'QA Neon',
        description: 'QA specialist',
        harnessId: 'antigravity',
        model: 'gemini-4-neon',
        permissionMode: 'ask',
        systemPrompt: 'Verify everything thoroughly.',
        skillIds: ['user:qa-audit'],
        mcpServerIds: ['mcp-playwright'],
        createdAt: 10,
        updatedAt: 10
      })

      const reloaded = new LocalStore(dir)
      const qa = reloaded.getAgent('agent-custom-qa')
      expect(qa?.model).toBe('gemini-4-neon')
      expect(qa?.mcpServerIds).toEqual(['mcp-playwright'])

      reloaded.deleteMcpServer('mcp-playwright')
      expect(reloaded.listMcpServers()).toHaveLength(0)
      expect(reloaded.getAgent('agent-custom-qa')?.mcpServerIds).toEqual([])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('reconciles built-in agents and templates to installed harnesses while preserving custom agents', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cotm-reconcile-test-'))
    try {
      const store = new LocalStore(dir)
      store.saveAgent({
        id: 'agent-custom-claude',
        name: 'Custom Claude',
        description: 'User explicitly chose claude',
        harnessId: 'claude',
        permissionMode: 'ask',
        systemPrompt: 'Custom prompt',
        skillIds: [],
        mcpServerIds: [],
        builtIn: false,
        createdAt: 1,
        updatedAt: 1
      })

      store.reconcileBuiltInAgentHarnesses(['antigravity'])

      const builtIns = store.listAgents().filter((a) => a.builtIn)
      expect(builtIns.every((a) => a.harnessId === 'antigravity')).toBe(true)
      expect(store.getAgent('agent-custom-claude')?.harnessId).toBe('claude')

      const templates = store.listWorkflowTemplates(['antigravity'])
      for (const tpl of templates) {
        expect(tpl.stages.every((st) => st.harnessId === 'antigravity')).toBe(true)
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
