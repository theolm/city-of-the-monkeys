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
  preferredBranch?: string,
  exactBranch = false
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

  if (exactBranch && branch !== preferredBranch) throw new Error('Branch already exists. Choose a different branch.')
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

async function isWorkingTreeClean(dirPath: string): Promise<boolean> {
  const { stdout } = await execFileAsync('git', ['status', '--porcelain'], {
    cwd: dirPath,
    timeout: 4_000
  })
  return stdout.trim().length === 0
}

export async function mergeWorktreeBranch(
  repoPath: string,
  worktreePath: string,
  branch: string
): Promise<{ mergedInto: string; sha: string }> {
  if (!(await isWorkingTreeClean(worktreePath))) {
    throw new Error(
      'A worktree possui alterações não comitadas. Faça commit (no painel Diff) antes de fazer merge.'
    )
  }
  if (!(await isWorkingTreeClean(repoPath))) {
    throw new Error(
      'O repositório principal possui alterações não comitadas. Limpe ou comite antes de fazer merge.'
    )
  }

  const { stdout: currentBranchOut } = await execFileAsync(
    'git',
    ['symbolic-ref', '--short', 'HEAD'],
    { cwd: repoPath, timeout: 3_000 }
  )
  const mergedInto = currentBranchOut.trim() || 'HEAD'

  await execFileAsync(
    'git',
    ['merge', '--no-ff', branch, '-m', `Merge workflow branch '${branch}'`],
    { cwd: repoPath, timeout: 15_000 }
  )

  const { stdout: shaOut } = await execFileAsync('git', ['rev-parse', '--short', 'HEAD'], {
    cwd: repoPath,
    timeout: 3_000
  })

  return { mergedInto, sha: shaOut.trim() }
}

export async function createWorktreePullRequest(
  worktreePath: string,
  branch: string,
  title: string,
  body: string,
  env: Record<string, string>
): Promise<{ url: string }> {
  if (!(await isWorkingTreeClean(worktreePath))) {
    throw new Error(
      'A worktree possui alterações não comitadas. Faça commit (no painel Diff) antes de abrir o PR.'
    )
  }

  await execFileAsync('git', ['push', '-u', 'origin', branch], {
    cwd: worktreePath,
    env,
    timeout: 30_000
  })

  const { stdout } = await execFileAsync(
    'gh',
    ['pr', 'create', '--title', title, '--body', body],
    {
      cwd: worktreePath,
      env,
      timeout: 30_000
    }
  )

  const url = stdout.trim().split('\n').pop()?.trim() ?? ''
  return { url }
}
