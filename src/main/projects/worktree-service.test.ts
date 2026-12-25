import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  createWorkflowWorktree,
  mergeWorktreeBranch,
  removeWorkflowWorktree,
  slugifyBranchName
} from './worktree-service'

describe('worktree-service', () => {
  it('slugifies branch names cleanly', () => {
    expect(slugifyBranchName('wf/Refatorar Autenticação OAuth!')).toBe(
      'wf/refatorar-autenticacao-oauth'
    )
  })

  it('creates an isolated worktree on a new branch and cleans it up', async () => {
    const root = mkdtempSync(join(tmpdir(), 'cotm-wt-test-'))
    const repoDir = join(root, 'repo')
    const worktreesDir = join(root, 'worktrees')

    try {
      execFileSync('git', ['init', '-b', 'main', repoDir])
      execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: repoDir })
      execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: repoDir })
      writeFileSync(join(repoDir, 'README.md'), 'hello\n', 'utf-8')
      execFileSync('git', ['add', '-A'], { cwd: repoDir })
      execFileSync('git', ['commit', '-m', 'init'], { cwd: repoDir })

      const created = await createWorkflowWorktree(repoDir, worktreesDir, 'wf/feature-x')
      expect(created.branch).toBe('wf/feature-x')
      expect(existsSync(join(created.worktreePath, 'README.md'))).toBe(true)

      // Modify file in worktree; main repo stays clean
      writeFileSync(join(created.worktreePath, 'isolated.txt'), 'only in worktree\n', 'utf-8')
      expect(existsSync(join(repoDir, 'isolated.txt'))).toBe(false)

      // Refuses merge while worktree has uncommitted changes
      await expect(
        mergeWorktreeBranch(repoDir, created.worktreePath, created.branch)
      ).rejects.toThrow(/uncommitted changes/)

      // Commit in worktree and merge back into main
      execFileSync('git', ['add', '-A'], { cwd: created.worktreePath })
      execFileSync('git', ['commit', '-m', 'add isolated'], { cwd: created.worktreePath })

      const merged = await mergeWorktreeBranch(repoDir, created.worktreePath, created.branch)
      expect(merged.mergedInto).toBe('main')
      expect(existsSync(join(repoDir, 'isolated.txt'))).toBe(true)

      await removeWorkflowWorktree(repoDir, created.worktreePath)
      expect(existsSync(created.worktreePath)).toBe(false)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
