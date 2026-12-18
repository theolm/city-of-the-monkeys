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
})
