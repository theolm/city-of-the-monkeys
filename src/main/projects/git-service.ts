import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { existsSync, readFileSync, rmSync, statSync } from 'node:fs'
import { relative, resolve, sep } from 'node:path'
import type { GitFileChange, GitFileChangeStatus, GitRepoChanges } from '../../shared/types'
import { inspectGitMetadata } from './project-service'

const execFileAsync = promisify(execFile)
const MAX_UNTRACKED_DIFF_BYTES = 64 * 1024

function assertInsideRepo(repoPath: string, filePath: string): string {
  const root = resolve(repoPath)
  const target = resolve(root, filePath)
  const rel = relative(root, target)
  if (rel.startsWith('..') || rel === '' || target === root || rel.startsWith(sep)) {
    throw new Error(`Invalid file path outside repository: ${filePath}`)
  }
  return target
}

function mapPorcelainStatus(xy: string): GitFileChangeStatus {
  if (xy === '??') return 'untracked'
  if (xy.includes('R')) return 'renamed'
  if (xy.includes('A')) return 'added'
  if (xy.includes('D')) return 'deleted'
  return 'modified'
}

function parseNumstat(stdout: string): Map<string, { additions: number; deletions: number }> {
  const map = new Map<string, { additions: number; deletions: number }>()
  for (const line of stdout.split('\n')) {
    if (!line.trim()) continue
    const [addRaw, delRaw, ...pathParts] = line.split('\t')
    const filePath = pathParts.join('\t').trim()
    if (!filePath) continue
    const additions = addRaw === '-' ? 0 : Number.parseInt(addRaw, 10) || 0
    const deletions = delRaw === '-' ? 0 : Number.parseInt(delRaw, 10) || 0
    map.set(filePath, { additions, deletions })
  }
  return map
}

async function hasHeadCommit(repoPath: string): Promise<boolean> {
  try {
    await execFileAsync('git', ['rev-parse', '--verify', 'HEAD'], {
      cwd: repoPath,
      timeout: 3_000
    })
    return true
  } catch {
    return false
  }
}

type Comparison = { base: string; head: string }

export async function getRepoChanges(repoPath: string, comparison?: Comparison): Promise<GitRepoChanges> {
  if (comparison) {
    const range = `${comparison.base}...${comparison.head}`
    const options = { cwd: repoPath, timeout: 10000, maxBuffer: 4 * 1024 * 1024 }
    const [names, stats] = await Promise.all(
      ['--name-status', '--numstat'].map(flag =>
        execFileAsync('git', ['diff', '--no-renames', '-z', flag, range], options)
      )
    )
    const entries = names.stdout.split('\0')
    const counts = stats.stdout.split('\0')
    const files: GitFileChange[] = []
    for (let i = 0; i + 1 < entries.length; i += 2) {
      const [added, deleted] = counts[i / 2].split('\t')
      files.push({
        path: entries[i + 1], status: mapPorcelainStatus(entries[i]),
        additions: Number(added) || 0, deletions: Number(deleted) || 0
      })
    }
    return {
      isGitRepo: true, branch: comparison.head.slice(0, 8), files,
      totalAdditions: files.reduce((sum, file) => sum + file.additions, 0),
      totalDeletions: files.reduce((sum, file) => sum + file.deletions, 0)
    }
  }
  const meta = await inspectGitMetadata(repoPath)
  if (!meta.isGitRepo) {
    return { isGitRepo: false, files: [], totalAdditions: 0, totalDeletions: 0 }
  }

  const headExists = await hasHeadCommit(repoPath)
  const [{ stdout: statusOut }, numstatOut] = await Promise.all([
    execFileAsync('git', ['status', '--porcelain=v1', '-uall'], {
      cwd: repoPath,
      timeout: 5_000,
      maxBuffer: 4 * 1024 * 1024
    }),
    execFileAsync(
      'git',
      headExists ? ['diff', '--numstat', 'HEAD'] : ['diff', '--numstat'],
      {
        cwd: repoPath,
        timeout: 5_000,
        maxBuffer: 4 * 1024 * 1024
      }
    )
      .then((r) => r.stdout)
      .catch(() => '')
  ])

  const stats = parseNumstat(numstatOut)
  const files: GitFileChange[] = []

  for (const rawLine of statusOut.split('\n')) {
    if (rawLine.length < 4) continue
    const xy = rawLine.slice(0, 2)
    let pathPart = rawLine.slice(3).trim()
    // Handle renamed format: "old -> new"
    const arrowIdx = pathPart.indexOf(' -> ')
    if (arrowIdx >= 0) {
      pathPart = pathPart.slice(arrowIdx + 4).trim()
    }
    // Strip surrounding quotes if git quoted special chars
    if (pathPart.startsWith('"') && pathPart.endsWith('"')) {
      pathPart = pathPart.slice(1, -1)
    }
    if (!pathPart) continue

    const status = mapPorcelainStatus(xy)
    let additions = stats.get(pathPart)?.additions ?? 0
    const deletions = stats.get(pathPart)?.deletions ?? 0

    if (status === 'untracked' && additions === 0) {
      try {
        const abs = assertInsideRepo(repoPath, pathPart)
        const st = statSync(abs)
        if (st.isFile() && st.size <= MAX_UNTRACKED_DIFF_BYTES) {
          const content = readFileSync(abs, 'utf-8')
          additions = content ? content.split('\n').length : 0
        }
      } catch {
        // ignore unreadable untracked file
      }
    }

    files.push({ path: pathPart, status, additions, deletions })
  }

  const totalAdditions = files.reduce((sum, f) => sum + f.additions, 0)
  const totalDeletions = files.reduce((sum, f) => sum + f.deletions, 0)

  return {
    isGitRepo: true,
    branch: meta.gitBranch,
    files,
    totalAdditions,
    totalDeletions
  }
}

export async function getFileDiff(
  repoPath: string,
  filePath: string,
  untracked = false,
  comparison?: Comparison
): Promise<string> {
  const abs = assertInsideRepo(repoPath, filePath)
  if (comparison) {
    const { stdout } = await execFileAsync('git', [
      '--literal-pathspecs', 'diff', '--no-renames', '--no-ext-diff', '--no-textconv',
      `${comparison.base}...${comparison.head}`, '--', filePath
    ], { cwd: repoPath, timeout: 10000, maxBuffer: 4 * 1024 * 1024 })
    return stdout
  }

  if (untracked) {
    if (!existsSync(abs)) return ''
    const st = statSync(abs)
    if (!st.isFile()) return ''
    if (st.size > MAX_UNTRACKED_DIFF_BYTES) {
      return `--- /dev/null\n+++ b/${filePath}\n@@ -0,0 +1,1 @@\n+[Arquivo novo muito grande (${Math.round(st.size / 1024)} KB) para pré-visualização]`
    }
    const buf = readFileSync(abs)
    if (buf.includes(0)) {
      return `--- /dev/null\n+++ b/${filePath}\n@@ -0,0 +1,1 @@\n+[Arquivo binário novo]`
    }
    const lines = buf.toString('utf-8').split('\n')
    const added = lines.map((l) => `+${l}`).join('\n')
    return `--- /dev/null\n+++ b/${filePath}\n@@ -0,0 +1,${lines.length} @@\n${added}`
  }

  const headExists = await hasHeadCommit(repoPath)
  const args = headExists
    ? ['diff', 'HEAD', '--', filePath]
    : ['diff', '--', filePath]

  const { stdout } = await execFileAsync('git', args, {
    cwd: repoPath,
    timeout: 5_000,
    maxBuffer: 4 * 1024 * 1024
  })

  if (stdout.trim()) return stdout

  // Fallback for staged-only changes when no HEAD exists
  const { stdout: cached } = await execFileAsync('git', ['diff', '--cached', '--', filePath], {
    cwd: repoPath,
    timeout: 5_000,
    maxBuffer: 4 * 1024 * 1024
  })
  return cached
}

export async function revertFile(
  repoPath: string,
  filePath: string,
  untracked = false
): Promise<void> {
  const abs = assertInsideRepo(repoPath, filePath)
  if (untracked) {
    if (existsSync(abs)) {
      rmSync(abs, { force: true })
    }
    return
  }

  const headExists = await hasHeadCommit(repoPath)
  await execFileAsync(
    'git',
    headExists ? ['checkout', 'HEAD', '--', filePath] : ['checkout', '--', filePath],
    { cwd: repoPath, timeout: 5_000 }
  )
}

export async function commitAll(repoPath: string, message: string): Promise<{ sha: string }> {
  const trimmed = message.trim()
  if (!trimmed) {
    throw new Error('A mensagem de commit não pode estar vazia.')
  }
  await execFileAsync('git', ['add', '-A'], { cwd: repoPath, timeout: 10_000 })
  await execFileAsync('git', ['commit', '-m', trimmed], { cwd: repoPath, timeout: 10_000 })
  const { stdout } = await execFileAsync('git', ['rev-parse', '--short', 'HEAD'], {
    cwd: repoPath,
    timeout: 3_000
  })
  return { sha: stdout.trim() }
}
