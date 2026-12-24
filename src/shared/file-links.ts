/**
 * Pure helpers for recognizing local file references rendered by agents in chat Markdown.
 *
 * Supported forms:
 * - `file:///abs/path.ts`, `file://localhost/abs/path.ts`
 * - Absolute paths: `/abs/path.ts`
 * - Home-relative paths: `~/notes.md`
 * - Repository-relative paths: `src/main/index.ts`, `./README.md`, `../other/file.ts`
 * - Optional line ranges: `#L10`, `#L10-L20`, `#L10-20`, `:10`, `:10-20`, `:10:5`
 *
 * Remote URLs (`http:`, `https:`, `mailto:` and any other scheme) and pure in-page
 * anchors (`#section`) are NOT treated as file links.
 */

export type ParsedFileHref = {
  /** Decoded path exactly as written (absolute, `~/`-prefixed, or relative). */
  path: string
  lineStart?: number
  lineEnd?: number
}

export const IMAGE_EXTENSIONS = [
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'svg',
  'bmp',
  'ico',
  'avif'
] as const

const IMAGE_EXTENSION_SET = new Set<string>(IMAGE_EXTENSIONS)

const SCHEME_RE = /^([a-z][a-z0-9+.-]*):/i
/** `file.ts:12` looks like a scheme to a URL parser; it is really a path with a line suffix. */
const PATH_WITH_LINE_RE = /^[^/:#?]+\.[a-z0-9]+:\d+/i

export function hasUrlScheme(href: string): boolean {
  const trimmed = href.trim()
  if (PATH_WITH_LINE_RE.test(trimmed)) return false
  return SCHEME_RE.test(trimmed)
}

export function isRemoteUrl(href: string): boolean {
  return /^https?:\/\//i.test(href.trim())
}

export function isExternalHref(href: string): boolean {
  return /^(https?:\/\/|mailto:)/i.test(href.trim())
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

function toLineNumber(value: string | undefined): number | undefined {
  if (!value) return undefined
  const n = Number.parseInt(value, 10)
  return Number.isFinite(n) && n > 0 ? n : undefined
}

export function parseFileHref(href: string | undefined | null): ParsedFileHref | null {
  if (!href) return null
  let raw = href.trim()
  if (!raw || raw.startsWith('#')) return null

  if (hasUrlScheme(raw)) {
    const scheme = SCHEME_RE.exec(raw)?.[1].toLowerCase()
    if (scheme !== 'file') return null
    raw = raw.replace(/^file:(\/\/)?/i, '')
    if (raw.toLowerCase().startsWith('localhost/')) {
      raw = raw.slice('localhost'.length)
    }
  }

  let fragment = ''
  const hashIndex = raw.indexOf('#')
  if (hashIndex >= 0) {
    fragment = raw.slice(hashIndex + 1)
    raw = raw.slice(0, hashIndex)
  }
  const queryIndex = raw.indexOf('?')
  if (queryIndex >= 0) {
    raw = raw.slice(0, queryIndex)
  }

  let path = safeDecode(raw)
  let lineStart: number | undefined
  let lineEnd: number | undefined

  const fragmentMatch = /^L(\d+)(?:C\d+)?(?:-L?(\d+)(?:C\d+)?)?$/i.exec(fragment)
  if (fragmentMatch) {
    lineStart = toLineNumber(fragmentMatch[1])
    lineEnd = toLineNumber(fragmentMatch[2])
  } else {
    const suffixMatch = /:(\d+)(?:-(\d+))?(?::\d+)?$/.exec(path)
    if (suffixMatch) {
      lineStart = toLineNumber(suffixMatch[1])
      lineEnd = toLineNumber(suffixMatch[2])
      path = path.slice(0, suffixMatch.index)
    }
  }

  if (!path) return null
  if (lineStart !== undefined && lineEnd !== undefined && lineEnd < lineStart) {
    lineEnd = undefined
  }

  return {
    path,
    ...(lineStart !== undefined ? { lineStart } : {}),
    ...(lineEnd !== undefined ? { lineEnd } : {})
  }
}

export function getFileExtension(path: string): string {
  const base = path.split(/[\\/]/).pop() ?? ''
  const dot = base.lastIndexOf('.')
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : ''
}

export function isImagePath(path: string): boolean {
  return IMAGE_EXTENSION_SET.has(getFileExtension(path))
}

export function formatLineRange(lineStart?: number, lineEnd?: number): string {
  if (!lineStart) return ''
  return lineEnd && lineEnd !== lineStart ? `L${lineStart}-L${lineEnd}` : `L${lineStart}`
}
