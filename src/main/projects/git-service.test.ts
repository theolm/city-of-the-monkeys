import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { commitAll, getFileDiff, getRepoChanges, revertFile } from './git-service'

describe('git-service', () => {
  it('lists modified and untracked files, diffs them, reverts, commits, and blocks path traversal', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cotm-git-test-'))
    try {
      execFileSync('git', ['init', '-b', 'main'], { cwd: dir })
      execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir })
      execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: dir })

      writeFileSync(join(dir, 'hello.txt'), 'line 1\nline 2\n', 'utf-8')
      execFileSync('git', ['add', '-A'], { cwd: dir })
      execFileSync('git', ['commit', '-m', 'init'], { cwd: dir })

      // Modify tracked file and add untracked file
      writeFileSync(join(dir, 'hello.txt'), 'line 1\nline 2 updated\nline 3\n', 'utf-8')
      writeFileSync(join(dir, 'new-file.txt'), 'brand new\n', 'utf-8')

      const changes = await getRepoChanges(dir)
      expect(changes.isGitRepo).toBe(true)
      expect(changes.branch).toBe('main')
      expect(changes.files.map((f) => f.path).sort()).toEqual(['hello.txt', 'new-file.txt'])

      const trackedDiff = await getFileDiff(dir, 'hello.txt', false)
      expect(trackedDiff).toContain('+line 2 updated')
      expect(trackedDiff).toContain('-line 2')

      const untrackedDiff = await getFileDiff(dir, 'new-file.txt', true)
      expect(untrackedDiff).toContain('+brand new')

      // Guard against path traversal
      await expect(getFileDiff(dir, '../outside.txt', true)).rejects.toThrow(/outside repository/)

      // Revert untracked file
      await revertFile(dir, 'new-file.txt', true)
      const afterRevert = await getRepoChanges(dir)
      expect(afterRevert.files.map((f) => f.path)).toEqual(['hello.txt'])

      // Commit remaining change
      const { sha } = await commitAll(dir, 'update hello')
      expect(sha.length).toBeGreaterThanOrEqual(7)
      const clean = await getRepoChanges(dir)
      expect(clean.files).toHaveLength(0)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
