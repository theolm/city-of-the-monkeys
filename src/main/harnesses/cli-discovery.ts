import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { accessSync, constants, existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { HarnessId, HarnessModelOption, HarnessStatus } from '../../shared/types'

const execFileAsync = promisify(execFile)

const PATH_START_MARKER = '__COTM_PATH_START__'
const PATH_END_MARKER = '__COTM_PATH_END__'

const HARNESS_META: Array<{ id: HarnessId; label: string; binaryName: string }> = [
  { id: 'antigravity', label: 'Antigravity', binaryName: 'agy' },
  { id: 'claude', label: 'Claude Code', binaryName: 'claude' },
  { id: 'codex', label: 'Codex', binaryName: 'codex' }
]

export const DEFAULT_HARNESS_MODELS: Record<HarnessId, HarnessModelOption[]> = {
  antigravity: [
    { id: 'gemini-4-neon-high', label: 'Gemini Neon (High)' },
    { id: 'gemini-4-neon-medium', label: 'Gemini Neon (Medium)' },
    { id: 'gemini-4-neon-low', label: 'Gemini Neon (Low)' },
    { id: 'gemini-4-carbon-high', label: 'Gemini Carbon (High)' },
    { id: 'gemini-4-carbon-medium', label: 'Gemini Carbon (Medium)' }
  ],
  claude: [
    { id: 'claude-opus-4-6', label: 'Claude Opus 4.6' },
    { id: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6' },
    { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5' },
    { id: 'opus', label: 'Opus (CLI alias)' },
    { id: 'sonnet', label: 'Sonnet (CLI alias)' },
    { id: 'haiku', label: 'Haiku (CLI alias)' }
  ],
  codex: [
    { id: 'gpt-5.4', label: 'GPT-5.4' },
    { id: 'gpt-5.3-codex', label: 'GPT-5.3 Codex' },
    { id: 'gpt-5.2-codex', label: 'GPT-5.2 Codex' },
    { id: 'o3', label: 'o3' },
    { id: 'o4-mini', label: 'o4-mini' }
  ]
}

export function parseAgyModelsOutput(output: string): HarnessModelOption[] {
  const models: HarnessModelOption[] = []
  const seen = new Set<string>()

  for (const rawLine of output.split('\n')) {
    const line = rawLine.trim()
    if (!line || !line.includes('\t')) continue
    const [rawId, ...labelParts] = line.split('\t')
    const id = rawId.trim()
    const label = labelParts.join(' ').trim() || id
    if (!id || seen.has(id)) continue
    seen.add(id)
    models.push({ id, label })
  }

  return models
}

async function discoverHarnessModels(
  harnessId: HarnessId,
  executablePath: string,
  env: Record<string, string>
): Promise<HarnessModelOption[]> {
  if (harnessId === 'antigravity') {
    try {
      const { stdout } = await execFileAsync(executablePath, ['models'], {
        timeout: 5_000,
        env
      })
      const parsed = parseAgyModelsOutput(stdout)
      if (parsed.length > 0) return parsed
    } catch {
      // Fall back to curated defaults
    }
  }
  return DEFAULT_HARNESS_MODELS[harnessId]
}

let cachedShellEnv: Record<string, string> | null = null

export function extractMarkedPath(output: string): string | undefined {
  const startIdx = output.indexOf(PATH_START_MARKER)
  if (startIdx === -1) return undefined
  const afterStart = startIdx + PATH_START_MARKER.length
  const endIdx = output.indexOf(PATH_END_MARKER, afterStart)
  if (endIdx === -1) return undefined
  const value = output.slice(afterStart, endIdx).trim()
  return value || undefined
}

function discoverNvmBinDirs(home: string): string[] {
  const versionsDir = join(home, '.nvm', 'versions', 'node')
  if (!existsSync(versionsDir)) return []
  try {
    return readdirSync(versionsDir)
      .sort()
      .reverse()
      .map((entry) => join(versionsDir, entry, 'bin'))
      .filter((dir) => existsSync(dir))
  } catch {
    return []
  }
}

async function probeShellPath(shell: string, baseEnv: Record<string, string>): Promise<string | undefined> {
  const probeCmd = `printf "${PATH_START_MARKER}%s${PATH_END_MARKER}" "$PATH"`
  // Try interactive login shell first so ~/.zshrc and ~/.zprofile (nvm, fnm, mise, Homebrew) are both loaded
  // when Electron is launched from Finder/Spotlight with a minimal GUI PATH.
  for (const args of [
    ['-ilc', probeCmd],
    ['-lc', probeCmd]
  ]) {
    try {
      const { stdout } = await execFileAsync(shell, args, {
        timeout: 3_000,
        env: baseEnv
      })
      const extracted = extractMarkedPath(stdout)
      if (extracted) return extracted
    } catch {
      // Try next shell mode
    }
  }
  return undefined
}

/**
 * Resolves the user's login/interactive shell PATH on macOS so GUI-launched Electron apps
 * can locate CLIs installed via Homebrew, nvm, fnm, mise, asdf, volta, pnpm, ~/.local/bin, etc.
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
    join(home, '.local', 'share', 'mise', 'shims'),
    join(home, '.asdf', 'shims'),
    join(home, '.volta', 'bin'),
    join(home, '.bun', 'bin'),
    join(home, '.npm-global', 'bin'),
    join(home, 'Library', 'pnpm'),
    join(home, '.local', 'share', 'pnpm'),
    join(home, '.cargo', 'bin'),
    join(home, 'go', 'bin'),
    ...discoverNvmBinDirs(home),
    '/opt/homebrew/bin',
    '/opt/homebrew/sbin',
    '/usr/local/bin',
    '/usr/bin',
    '/bin'
  ]

  let shellPath = baseEnv.PATH ?? ''
  if (process.platform === 'darwin' || process.platform === 'linux') {
    const shell = baseEnv.SHELL || '/bin/zsh'
    const probed = await probeShellPath(shell, baseEnv)
    if (probed) {
      shellPath = probed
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
          installed: false,
          models: DEFAULT_HARNESS_MODELS[meta.id]
        }
      }
      const [version, models] = await Promise.all([
        readBinaryVersion(executablePath, env),
        discoverHarnessModels(meta.id, executablePath, env)
      ])
      return {
        id: meta.id,
        label: meta.label,
        binaryName: meta.binaryName,
        installed: true,
        executablePath,
        version,
        models
      }
    })
  )

  return results
}
