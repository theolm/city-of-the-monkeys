import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { accessSync, constants, existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { HarnessId, HarnessStatus } from '../../shared/types'

const execFileAsync = promisify(execFile)

const HARNESS_META: Array<{ id: HarnessId; label: string; binaryName: string }> = [
  { id: 'antigravity', label: 'Antigravity', binaryName: 'agy' },
  { id: 'claude', label: 'Claude Code', binaryName: 'claude' },
  { id: 'codex', label: 'Codex', binaryName: 'codex' }
]

let cachedShellEnv: Record<string, string> | null = null

/**
 * Resolves the user's login shell PATH on macOS so GUI-launched Electron apps can locate
 * CLIs installed via Homebrew, asdf, nvm, ~/.local/bin, etc.
 */
export async function resolveShellEnv(): Promise<Record<string, string>> {
  if (cachedShellEnv) return { ...cachedShellEnv }

  const baseEnv: Record<string, string> = {}
  for (const [k, v] of Object.entries(process.env)) {
    if (typeof v === 'string') baseEnv[k] = v
  }

  const home = homedir()
  const fallbackDirs = [
    join(home, '.local', 'bin'),
    join(home, '.asdf', 'shims'),
    join(home, '.volta', 'bin'),
    join(home, '.bun', 'bin'),
    '/opt/homebrew/bin',
    '/opt/homebrew/sbin',
    '/usr/local/bin',
    '/usr/bin',
    '/bin'
  ]

  let shellPath = baseEnv.PATH ?? ''
  if (process.platform === 'darwin' || process.platform === 'linux') {
    const shell = baseEnv.SHELL || '/bin/zsh'
    try {
      const { stdout } = await execFileAsync(shell, ['-lc', 'printf "%s" "$PATH"'], {
        timeout: 3_000,
        env: baseEnv
      })
      if (stdout.trim()) {
        shellPath = stdout.trim()
      }
    } catch {
      // Fallback to inherited PATH + common directories
    }
  }

  const mergedParts = [...shellPath.split(':'), ...fallbackDirs].filter(Boolean)
  const dedupedPath = [...new Set(mergedParts)].join(':')
  baseEnv.PATH = dedupedPath

  cachedShellEnv = baseEnv
  return { ...baseEnv }
}

function isExecutable(filePath: string): boolean {
  try {
    if (!existsSync(filePath)) return false
    accessSync(filePath, constants.X_OK)
    return true
  } catch {
    return false
  }
}

export function findBinaryInPath(binaryName: string, pathEnv: string): string | undefined {
  for (const dir of pathEnv.split(':')) {
    if (!dir) continue
    const candidate = join(dir, binaryName)
    if (isExecutable(candidate)) {
      return candidate
    }
  }
  return undefined
}

async function readBinaryVersion(executablePath: string, env: Record<string, string>): Promise<string | undefined> {
  try {
    const { stdout } = await execFileAsync(executablePath, ['--version'], {
      timeout: 3_000,
      env
    })
    const firstLine = stdout.trim().split('\n')[0]?.trim()
    return firstLine || undefined
  } catch {
    return undefined
  }
}

export async function discoverHarnesses(): Promise<HarnessStatus[]> {
  cachedShellEnv = null
  const env = await resolveShellEnv()
  const pathEnv = env.PATH ?? ''

  const results = await Promise.all(
    HARNESS_META.map(async (meta): Promise<HarnessStatus> => {
      const executablePath = findBinaryInPath(meta.binaryName, pathEnv)
      if (!executablePath) {
        return {
          id: meta.id,
          label: meta.label,
          binaryName: meta.binaryName,
          installed: false
        }
      }
      const version = await readBinaryVersion(executablePath, env)
      return {
        id: meta.id,
        label: meta.label,
        binaryName: meta.binaryName,
        installed: true,
        executablePath,
        version
      }
    })
  )

  return results
}
