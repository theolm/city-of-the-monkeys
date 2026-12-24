import type { ToolCallRecord } from '@shared/types'

export type ToolCategory = 'read' | 'edit' | 'shell' | 'search' | 'mcp' | 'other'

export type DiffLine = {
  type: 'add' | 'del' | 'context' | 'hunk'
  text: string
}

export type ExtractedToolDiff = {
  filePath: string
  lines: DiffLine[]
  additions: number
  deletions: number
}

export type TurnDiffFileSummary = {
  filePath: string
  additions: number
  deletions: number
  editCount: number
}

const READ_RE = /\b(read|view_file|cat|open_file|list_dir|ls|inspect|get_file)\b/i
const EDIT_RE = /\b(edit|write|patch|replace|multi_edit|multiedit|filechange|file_change|create_file|update_file|apply_diff|notebookedit)\b/i
const SHELL_RE = /\b(bash|shell|exec|command|terminal|run_command|commandexecution|sh|zsh)\b/i
const SEARCH_RE = /\b(grep|glob|search|find|ripgrep|rg|web_search|websearch|webfetch|fetch)\b/i
const MCP_RE = /(^mcp__|mcp:|modelcontextprotocol)/i

export function classifyTool(tool: Pick<ToolCallRecord, 'title' | 'kind'>): ToolCategory {
  const kind = (tool.kind ?? '').trim()
  const title = (tool.title ?? '').trim()
  const combined = `${kind} ${title}`

  if (MCP_RE.test(kind) || MCP_RE.test(title)) return 'mcp'
  if (EDIT_RE.test(kind) || EDIT_RE.test(title)) return 'edit'
  if (SHELL_RE.test(kind) || SHELL_RE.test(title)) return 'shell'
  if (SEARCH_RE.test(kind) || SEARCH_RE.test(title)) return 'search'
  if (READ_RE.test(kind) || READ_RE.test(title)) return 'read'
  if (combined.includes('diff')) return 'edit'
  return 'other'
}

function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`
}

/**
 * Produces a compact summary of a consecutive group of tool calls, e.g.:
 * `Read 4 files · Searched 2 patterns · Edited 1 file · Ran 2 commands`
 */
export function summarizeToolRun(tools: Pick<ToolCallRecord, 'title' | 'kind'>[]): string {
  const counts: Record<ToolCategory, number> = {
    read: 0,
    search: 0,
    edit: 0,
    shell: 0,
    mcp: 0,
    other: 0
  }

  for (const tool of tools) {
    counts[classifyTool(tool)] += 1
  }

  const parts: string[] = []
  if (counts.read > 0) parts.push(`Read ${pluralize(counts.read, 'file')}`)
  if (counts.search > 0) parts.push(`Searched ${pluralize(counts.search, 'pattern')}`)
  if (counts.edit > 0) parts.push(`Edited ${pluralize(counts.edit, 'file')}`)
  if (counts.shell > 0) parts.push(`Ran ${pluralize(counts.shell, 'command')}`)
  if (counts.mcp > 0) parts.push(`Called ${pluralize(counts.mcp, 'MCP tool')}`)
  if (counts.other > 0) parts.push(`Ran ${pluralize(counts.other, 'tool')}`)

  return parts.join(' · ') || `${pluralize(tools.length, 'tool')}`
}

function parseUnifiedDiff(raw: string, fallbackPath?: string): ExtractedToolDiff | null {
  const rawLines = raw.replace(/\r\n/g, '\n').split('\n')
  const hasMarkers = rawLines.some(
    (l) => l.startsWith('@@ ') || (l.startsWith('+++ ') && rawLines.some((m) => m.startsWith('--- ')))
  )
  if (!hasMarkers) return null

  let filePath = fallbackPath ?? ''
  const lines: DiffLine[] = []
  let additions = 0
  let deletions = 0

  for (const line of rawLines) {
    if (line.startsWith('+++ ')) {
      const candidate = line.slice(4).replace(/^b\//, '').trim()
      if (candidate && candidate !== '/dev/null') filePath = candidate
      continue
    }
    if (line.startsWith('--- ') || line.startsWith('diff --git ') || line.startsWith('index ')) {
      continue
    }
    if (line.startsWith('@@')) {
      lines.push({ type: 'hunk', text: line })
    } else if (line.startsWith('+')) {
      lines.push({ type: 'add', text: line.slice(1) })
      additions += 1
    } else if (line.startsWith('-')) {
      lines.push({ type: 'del', text: line.slice(1) })
      deletions += 1
    } else if (line.startsWith(' ')) {
      lines.push({ type: 'context', text: line.slice(1) })
    }
  }

  if (lines.length === 0) return null
  return { filePath: filePath || 'file', lines, additions, deletions }
}

function diffStrings(oldText: string, newText: string): { lines: DiffLine[]; additions: number; deletions: number } {
  const lines: DiffLine[] = []
  const oldLines = oldText ? oldText.replace(/\r\n/g, '\n').split('\n') : []
  const newLines = newText ? newText.replace(/\r\n/g, '\n').split('\n') : []

  // Trim shared prefix and suffix for compact context
  let prefix = 0
  while (prefix < oldLines.length && prefix < newLines.length && oldLines[prefix] === newLines[prefix]) {
    prefix += 1
  }
  let suffix = 0
  while (
    suffix < oldLines.length - prefix &&
    suffix < newLines.length - prefix &&
    oldLines[oldLines.length - 1 - suffix] === newLines[newLines.length - 1 - suffix]
  ) {
    suffix += 1
  }

  const contextBefore = oldLines.slice(Math.max(0, prefix - 2), prefix)
  const removed = oldLines.slice(prefix, oldLines.length - suffix)
  const added = newLines.slice(prefix, newLines.length - suffix)
  const contextAfter = oldLines.slice(oldLines.length - suffix, Math.min(oldLines.length, oldLines.length - suffix + 2))

  for (const text of contextBefore) lines.push({ type: 'context', text })
  for (const text of removed) lines.push({ type: 'del', text })
  for (const text of added) lines.push({ type: 'add', text })
  for (const text of contextAfter) lines.push({ type: 'context', text })

  return { lines, additions: added.length, deletions: removed.length }
}

function pickString(obj: Record<string, unknown>, keys: string[]): string | undefined {
  for (const k of keys) {
    if (typeof obj[k] === 'string' && obj[k]) return obj[k] as string
  }
  return undefined
}

/**
 * Attempts to extract a structured line-by-line diff from a file-editing tool call.
 * Supports Claude Code (`Edit`, `MultiEdit`, `Write`), Antigravity (`edit_file`, `write_file`),
 * and Codex/generic unified diffs.
 */
export function extractToolDiff(tool: ToolCallRecord): ExtractedToolDiff | null {
  const category = classifyTool(tool)

  // Try structured JSON input first
  if (tool.input) {
    try {
      const parsed = JSON.parse(tool.input) as Record<string, unknown>
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const filePath = pickString(parsed, ['file_path', 'path', 'Path', 'TargetFile', 'filePath', 'filename'])

        // MultiEdit / Edits array
        const editsRaw = Array.isArray(parsed.edits)
          ? parsed.edits
          : Array.isArray(parsed.Edits)
            ? parsed.Edits
            : null
        if (filePath && editsRaw && editsRaw.length > 0) {
          const allLines: DiffLine[] = []
          let additions = 0
          let deletions = 0
          for (const rawEdit of editsRaw) {
            if (!rawEdit || typeof rawEdit !== 'object') continue
            const e = rawEdit as Record<string, unknown>
            const oldStr = pickString(e, ['old_string', 'Target', 'oldText', 'search']) ?? ''
            const newStr = pickString(e, ['new_string', 'Replacement', 'newText', 'replace']) ?? ''
            if (allLines.length > 0) allLines.push({ type: 'hunk', text: '···' })
            const d = diffStrings(oldStr, newStr)
            allLines.push(...d.lines)
            additions += d.additions
            deletions += d.deletions
          }
          if (allLines.length > 0) {
            return { filePath, lines: allLines, additions, deletions }
          }
        }

        // Single old -> new replacement
        const oldStr = pickString(parsed, ['old_string', 'Target', 'oldText', 'old_str'])
        const newStr = pickString(parsed, ['new_string', 'Replacement', 'newText', 'new_str'])
        if (filePath && (oldStr !== undefined || newStr !== undefined)) {
          const d = diffStrings(oldStr ?? '', newStr ?? '')
          if (d.lines.length > 0) {
            return { filePath, ...d }
          }
        }

        // Full file write
        const content = pickString(parsed, ['content', 'Content', 'CodeContent', 'text'])
        if (filePath && content !== undefined && category === 'edit') {
          const contentLines = content.replace(/\r\n/g, '\n').split('\n')
          const capped = contentLines.slice(0, 80)
          const lines: DiffLine[] = capped.map((text) => ({ type: 'add', text }))
          if (contentLines.length > capped.length) {
            lines.push({
              type: 'hunk',
              text: `… ${contentLines.length - capped.length} more added lines`
            })
          }
          return { filePath, lines, additions: contentLines.length, deletions: 0 }
        }
      }
    } catch {
      // Not JSON — fall through to unified diff detection
    }
  }

  // Fallback: unified diff in output or input
  const fromOutput = tool.output ? parseUnifiedDiff(tool.output) : null
  if (fromOutput) return fromOutput
  const fromInput = tool.input ? parseUnifiedDiff(tool.input) : null
  if (fromInput) return fromInput

  return null
}

/** Aggregates all modified files across a turn's tool calls for the Turn Diff Rollup. */
export function buildTurnDiffRollup(tools: ToolCallRecord[] | undefined): TurnDiffFileSummary[] {
  if (!tools || tools.length === 0) return []
  const byFile = new Map<string, TurnDiffFileSummary>()

  for (const tool of tools) {
    const diff = extractToolDiff(tool)
    if (!diff) continue
    const existing = byFile.get(diff.filePath)
    if (existing) {
      existing.additions += diff.additions
      existing.deletions += diff.deletions
      existing.editCount += 1
    } else {
      byFile.set(diff.filePath, {
        filePath: diff.filePath,
        additions: diff.additions,
        deletions: diff.deletions,
        editCount: 1
      })
    }
  }

  return Array.from(byFile.values())
}
