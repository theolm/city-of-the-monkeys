import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { basename, join } from 'node:path'
import { randomUUID } from 'node:crypto'

const execFileAsync = promisify(execFile)

export function slugifyBranchName(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9/_-]+/g, '-')
    .replace(/\/+/g, '/')
    .replace(/-+/g, '-')
    .replace(/^[-/]+|[-/]+$/g, '')
    .slice(0, 48)
  return cleaned || 'workflow'
}

export async function createWorkflowWorktree(
  repoPath: string,
  worktreesRootDir: string,
  preferredBranch?: string
): Promise<{ worktreePath: string; branch: string }> {
  mkdirSync(worktreesRootDir, { recursive: true })

  // Verify repo has at least one commit (required by git worktree add)
  try {
    await execFileAsync('git', ['rev-parse', '--verify', 'HEAD'], {
      cwd: repoPath,
      timeout: 3_000
    })
  } catch {
    throw new Error(
      'Este repositório ainda não possui commits. Faça um commit inicial antes de criar um Git Worktree.'
    )
  }

  const shortId = randomUUID().slice(0, 6)
  const repoSlug = slugifyBranchName(basename(repoPath) || 'repo')
  const baseBranch = preferredBranch?.trim()
    ? slugifyBranchName(preferredBranch.trim())
    : `wf/${shortId}`

  // Ensure branch name doesn't collide with an existing branch
  let branch = baseBranch
  try {
    await execFileAsync('git', ['show-ref', '--verify', '--quiet', `refs/heads/${branch}`], {
      cwd: repoPath,
      timeout: 3_000
    })
    branch = `${baseBranch}-${shortId}`
  } catch {
    // Branch does not exist yet — safe to use
  }

  const worktreePath = join(worktreesRootDir, `${repoSlug}-${shortId}`)
  await execFileAsync('git', ['worktree', 'add', '-b', branch, worktreePath], {
    cwd: repoPath,
    timeout: 15_000
  })

  return { worktreePath, branch }
}

export async function removeWorkflowWorktree(
  repoPath: string,
  worktreePath: string
): Promise<void> {
  if (!worktreePath) return
  try {
    await execFileAsync('git', ['worktree', 'remove', '--force', worktreePath], {
      cwd: repoPath,
      timeout: 10_000
    })
  } catch {
    if (existsSync(worktreePath)) {
      rmSync(worktreePath, { recursive: true, force: true })
    }
    try {
      await execFileAsync('git', ['worktree', 'prune'], {
        cwd: repoPath,
        timeout: 5_000
      })
    } catch {
      // ignore prune error
    }
  }
}
