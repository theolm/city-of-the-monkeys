import type { ComposerAttachment } from '@shared/types'

export type ActiveMention = {
  /** Index of the `@` character in the text. */
  start: number
  /** Current cursor index (exclusive end of the active mention token). */
  end: number
  /** Query typed after `@`. */
  query: string
}

/**
 * Finds an active `@file` mention at `cursorPos`.
 * Triggers only when `@` is at the start of the text or immediately preceded by whitespace
 * or opening punctuation, so email addresses like `user@example.com` do not trigger.
 */
export function findActiveMention(text: string, cursorPos: number): ActiveMention | null {
  const safeCursor = Math.max(0, Math.min(cursorPos, text.length))
  const before = text.slice(0, safeCursor)
  const atIndex = before.lastIndexOf('@')
  if (atIndex < 0) return null

  if (atIndex > 0) {
    const prevChar = before[atIndex - 1]
    if (!/[\s([{"'`]/.test(prevChar)) return null
  }

  const query = before.slice(atIndex + 1)
  // Stop matching once the user types whitespace
  if (/\s/.test(query)) return null

  return { start: atIndex, end: safeCursor, query }
}

/**
 * Replaces an active `@query` range with `@path ` and returns the updated text + cursor position.
 */
export function insertMention(
  text: string,
  mention: Pick<ActiveMention, 'start' | 'end'>,
  filePath: string
): { text: string; cursor: number } {
  const prefix = text.slice(0, mention.start)
  const suffix = text.slice(mention.end)
  const needsSpace = suffix.length === 0 || !/^\s/.test(suffix)
  const inserted = `@${filePath}${needsSpace ? ' ' : ''}`
  return {
    text: `${prefix}${inserted}${suffix}`,
    cursor: prefix.length + inserted.length
  }
}

/** Extracts `@path` mentions present in a draft so the composer can show subtle inline pills. */
export function extractFileMentions(text: string): string[] {
  const seen = new Set<string>()
  const results: string[] = []
  const re = /(?:^|[\s([{"'`])@([A-Za-z0-9_./-]+\.[A-Za-z0-9_-]+)/g
  let match: RegExpExecArray | null
  while ((match = re.exec(text)) !== null) {
    const path = match[1]
    if (!seen.has(path)) {
      seen.add(path)
      results.push(path)
    }
  }
  return results
}

function scoreFileMatch(filePath: string, queryLower: string): number {
  if (!queryLower) return 1
  const lower = filePath.toLowerCase()
  const baseStart = lower.lastIndexOf('/') + 1
  const base = lower.slice(baseStart)

  if (base === queryLower) return 10_000
  if (base.startsWith(queryLower)) return 8_000 - base.length
  const baseSub = base.indexOf(queryLower)
  if (baseSub >= 0) return 6_000 - baseSub * 10 - filePath.length
  const pathSub = lower.indexOf(queryLower)
  if (pathSub >= 0) return 4_000 - pathSub * 5 - filePath.length

  // Subsequence fuzzy match
  let qi = 0
  let consecutive = 0
  let score = 0
  for (let i = 0; i < lower.length && qi < queryLower.length; i += 1) {
    if (lower[i] === queryLower[qi]) {
      qi += 1
      consecutive += 1
      const atBoundary = i === 0 || lower[i - 1] === '/' || lower[i - 1] === '-' || lower[i - 1] === '_' || lower[i - 1] === '.'
      score += 10 + consecutive * 6 + (atBoundary ? 25 : 0) + (i >= baseStart ? 15 : 0)
    } else {
      consecutive = 0
    }
  }

  if (qi < queryLower.length) return -1
  return score - filePath.length * 0.5
}

/** Ranks workspace files against a fuzzy query, returning up to `limit` results. */
export function fuzzyMatchFiles(files: string[], query: string, limit = 12): string[] {
  const q = query.trim().toLowerCase()
  if (!q) return files.slice(0, limit)

  const scored: { file: string; score: number }[] = []
  for (const file of files) {
    const score = scoreFileMatch(file, q)
    if (score >= 0) {
      scored.push({ file, score })
    }
  }

  scored.sort((a, b) => b.score - a.score || a.file.localeCompare(b.file))
  return scored.slice(0, limit).map((item) => item.file)
}

/**
 * Formats a prompt + attached files/images into the final text sent to the harness adapter.
 * Uses exact absolute/relative paths so every local CLI harness (Antigravity, Claude Code, Codex)
 * can read or inspect the attachments directly.
 */
export function buildPromptWithAttachments(
  text: string,
  attachments: ComposerAttachment[]
): string {
  const trimmed = text.trim()
  if (attachments.length === 0) return trimmed

  const attachmentLines = attachments.map((att) => {
    const displayPath = att.relativePath || att.absPath
    return att.isImage
      ? `- [Image] ${att.absPath}`
      : `- [File] ${displayPath}${att.relativePath ? ` (${att.absPath})` : ''}`
  })

  const block = `Attached context:\n${attachmentLines.join('\n')}`
  return trimmed ? `${trimmed}\n\n${block}` : block
}
