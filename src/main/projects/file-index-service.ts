import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import { join, relative } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

const MAX_FILES = 5000
const GIT_TIMEOUT_MS = 4000
const IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'out',
  'build',
  '.next',
  '.nuxt',
  '.turbo',
  '.cache',
  'coverage',
  '__pycache__',
  '.venv',
  'venv',
  'target'
])

async function walkFallback(rootDir: string, limit: number): Promise<string[]> {
  const results: string[] = []
  const queue: string[] = [rootDir]

  while (queue.length > 0 && results.length < limit) {
    const dir = queue.shift()!
    let entries
    try {
      entries = await fs.readdir(dir, { withFileTypes: true })
    } catch {
      continue
    }

    for (const entry of entries) {
      if (results.length >= limit) break
      if (entry.name.startsWith('.') && entry.name !== '.env.example' && entry.name !== '.gitignore') {
        if (entry.isDirectory()) continue
      }
      const fullPath = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) {
          queue.push(fullPath)
        }
      } else if (entry.isFile()) {
        results.push(relative(rootDir, fullPath).split('\\').join('/'))
      }
    }
  }

  return results.sort()
}

/**
 * Lists files inside `rootDir` for `@file` fuzzy mentions.
 * Uses `git ls-files` when available so `.gitignore` rules are respected natively,
 * and falls back to a bounded directory walk for non-Git directories.
 */
export async function listWorkspaceFiles(rootDir: string, limit = MAX_FILES): Promise<string[]> {
  try {
    const { stdout } = await execFileAsync(
      'git',
      ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
      {
        cwd: rootDir,
        timeout: GIT_TIMEOUT_MS,
        maxBuffer: 16 * 1024 * 1024
      }
    )
    const files = stdout
      .split('\0')
      .filter((entry) => entry.length > 0)
      .slice(0, limit)
    return files
  } catch {
    return walkFallback(rootDir, limit)
  }
}
