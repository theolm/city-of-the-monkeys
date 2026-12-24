import { promises as fs } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join, relative, resolve } from 'node:path'
import type { FilePeek, ResolvedFileLink } from '../../shared/types'
import {
  getFileExtension,
  isImagePath,
  isRemoteUrl,
  parseFileHref
} from '../../shared/file-links'

/** Local images larger than this are rejected to keep IPC payloads reasonable. */
export const MAX_LOCAL_IMAGE_BYTES = 25 * 1024 * 1024
export const MAX_REMOTE_IMAGE_BYTES = 15 * 1024 * 1024
export const MAX_PEEK_IMAGE_BYTES = 5 * 1024 * 1024
const PEEK_READ_BYTES = 256 * 1024
const PEEK_MAX_LINES = 40
const PEEK_DEFAULT_LINES = 24
const PEEK_CONTEXT_LINES = 3
const PEEK_MAX_LINE_CHARS = 300
const PEEK_MAX_ENTRIES = 24
const REMOTE_FETCH_TIMEOUT_MS = 12_000

const IMAGE_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  avif: 'image/avif'
}

/**
 * Extensions that would execute code or install software when handed to the OS default
 * handler. Clicking an agent-provided link to one of these reveals it in Finder instead.
 */
const UNSAFE_OPEN_EXTENSIONS = new Set([
  'app',
  'command',
  'tool',
  'sh',
  'bash',
  'zsh',
  'csh',
  'ksh',
  'fish',
  'terminal',
  'scpt',
  'scptd',
  'applescript',
  'workflow',
  'action',
  'pkg',
  'mpkg',
  'dmg',
  'jar',
  'exe',
  'bat',
  'cmd',
  'com',
  'msi',
  'ps1',
  'vbs',
  'webloc',
  'inetloc',
  'fileloc',
  'prefpane',
  'kext',
  'plugin'
])

export type ResolvedLocalPath = {
  absPath: string
  lineStart?: number
  lineEnd?: number
}

/**
 * Resolves a Markdown href to an absolute local path. Relative paths resolve against
 * `baseDir` (the session working directory); without one, only absolute paths resolve.
 */
export function resolveLocalPath(href: string, baseDir?: string): ResolvedLocalPath | null {
  const parsed = parseFileHref(href)
  if (!parsed) return null

  let target = parsed.path
  if (target === '~' || target.startsWith('~/')) {
    target = join(homedir(), target.slice(1))
  } else if (!isAbsolute(target)) {
    if (!baseDir) return null
    target = resolve(baseDir, target)
  } else {
    target = resolve(target)
  }

  return {
    absPath: target,
    ...(parsed.lineStart !== undefined ? { lineStart: parsed.lineStart } : {}),
    ...(parsed.lineEnd !== undefined ? { lineEnd: parsed.lineEnd } : {})
  }
}

export function getRelativePathInside(baseDir: string | undefined, absPath: string): string | undefined {
  if (!baseDir) return undefined
  const rel = relative(resolve(baseDir), absPath)
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return undefined
  return rel.split('\\').join('/')
}

export async function describeFileLink(
  href: string,
  baseDir?: string
): Promise<ResolvedFileLink | null> {
  const resolved = resolveLocalPath(href, baseDir)
  if (!resolved) return null

  let exists = false
  let isDirectory = false
  let size: number | undefined
  try {
    const stat = await fs.stat(resolved.absPath)
    exists = true
    isDirectory = stat.isDirectory()
    size = stat.isFile() ? stat.size : undefined
  } catch {
    exists = false
  }

  const relativePath = getRelativePathInside(baseDir, resolved.absPath)
  return {
    absPath: resolved.absPath,
    ...(relativePath ? { relativePath } : {}),
    exists,
    isDirectory,
    isImage: !isDirectory && isImagePath(resolved.absPath),
    ...(size !== undefined ? { size } : {}),
    ...(resolved.lineStart !== undefined ? { lineStart: resolved.lineStart } : {}),
    ...(resolved.lineEnd !== undefined ? { lineEnd: resolved.lineEnd } : {})
  }
}

export function getImageMimeType(absPath: string): string | null {
  return IMAGE_MIME[getFileExtension(absPath)] ?? null
}

/**
 * Reads a local image file and returns it as a `data:` URL. Only regular files with an
 * image extension are accepted, so arbitrary files cannot be exfiltrated through `<img>`.
 * Delivering images as data URLs keeps the renderer CSP (`img-src 'self' data:`) intact.
 */
export async function readLocalImageAsDataUrl(
  absPath: string,
  maxBytes = MAX_LOCAL_IMAGE_BYTES
): Promise<string> {
  const mime = getImageMimeType(absPath)
  if (!mime) {
    throw new Error(`Not a supported image type: ${absPath}`)
  }
  const stat = await fs.stat(absPath).catch(() => null)
  if (!stat || !stat.isFile()) {
    throw new Error(`Image not found: ${absPath}`)
  }
  if (stat.size > maxBytes) {
    throw new Error(`Image is too large to preview (${Math.round(stat.size / 1024 / 1024)} MB)`)
  }
  const buffer = await fs.readFile(absPath)
  return `data:${mime};base64,${buffer.toString('base64')}`
}

type FetchLike = (input: string, init?: { signal?: AbortSignal }) => Promise<{
  ok: boolean
  status: number
  headers: { get(name: string): string | null }
  arrayBuffer(): Promise<ArrayBuffer>
}>

/** Downloads a remote http(s) image in the main process and returns it as a data URL. */
export async function fetchRemoteImageAsDataUrl(
  url: string,
  fetchImpl: FetchLike,
  maxBytes = MAX_REMOTE_IMAGE_BYTES
): Promise<string> {
  if (!isRemoteUrl(url)) {
    throw new Error('Only http(s) images can be fetched')
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REMOTE_FETCH_TIMEOUT_MS)
  try {
    const res = await fetchImpl(url, { signal: controller.signal })
    if (!res.ok) {
      throw new Error(`Image request failed with HTTP ${res.status}`)
    }
    const contentType = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
    if (!contentType.startsWith('image/')) {
      throw new Error(`URL did not return an image (${contentType || 'unknown type'})`)
    }
    const declaredLength = Number.parseInt(res.headers.get('content-length') ?? '', 10)
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      throw new Error('Remote image is too large to preview')
    }
    const buffer = Buffer.from(await res.arrayBuffer())
    if (buffer.byteLength > maxBytes) {
      throw new Error('Remote image is too large to preview')
    }
    return `data:${contentType};base64,${buffer.toString('base64')}`
  } finally {
    clearTimeout(timer)
  }
}

function looksBinary(buffer: Buffer): boolean {
  const sample = buffer.subarray(0, Math.min(buffer.length, 8192))
  return sample.includes(0)
}

/** Builds a lightweight hover preview for a file link (image thumbnail, text excerpt, or listing). */
export async function peekFileLink(href: string, baseDir?: string): Promise<FilePeek | null> {
  const described = await describeFileLink(href, baseDir)
  if (!described) return null

  if (!described.exists) {
    return { ...described, kind: 'missing' }
  }

  if (described.isDirectory) {
    const dirents = await fs.readdir(described.absPath, { withFileTypes: true }).catch(() => [])
    const entries = dirents
      .filter((d) => !d.name.startsWith('.'))
      .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name))
      .map((d) => (d.isDirectory() ? `${d.name}/` : d.name))
    return {
      ...described,
      kind: 'directory',
      entries: entries.slice(0, PEEK_MAX_ENTRIES),
      truncated: entries.length > PEEK_MAX_ENTRIES
    }
  }

  if (described.isImage) {
    if ((described.size ?? 0) > MAX_PEEK_IMAGE_BYTES) {
      return { ...described, kind: 'image' }
    }
    const imageDataUrl = await readLocalImageAsDataUrl(described.absPath, MAX_PEEK_IMAGE_BYTES).catch(
      () => undefined
    )
    return { ...described, kind: 'image', ...(imageDataUrl ? { imageDataUrl } : {}) }
  }

  const handle = await fs.open(described.absPath, 'r')
  let buffer: Buffer
  try {
    const chunk = Buffer.alloc(PEEK_READ_BYTES)
    const { bytesRead } = await handle.read(chunk, 0, PEEK_READ_BYTES, 0)
    buffer = chunk.subarray(0, bytesRead)
  } finally {
    await handle.close()
  }

  if (looksBinary(buffer)) {
    return { ...described, kind: 'binary' }
  }

  const allLines = buffer.toString('utf-8').split(/\r?\n/)
  const readWholeFile = (described.size ?? 0) <= PEEK_READ_BYTES
  let startIndex = 0
  let endIndex = Math.min(allLines.length, PEEK_DEFAULT_LINES)

  if (described.lineStart) {
    const requestedEnd = described.lineEnd ?? described.lineStart
    startIndex = Math.max(0, described.lineStart - 1 - PEEK_CONTEXT_LINES)
    endIndex = Math.min(allLines.length, requestedEnd + PEEK_CONTEXT_LINES, startIndex + PEEK_MAX_LINES)
  }

  const lines = allLines.slice(startIndex, endIndex).map((text, offset) => ({
    number: startIndex + offset + 1,
    text: text.length > PEEK_MAX_LINE_CHARS ? `${text.slice(0, PEEK_MAX_LINE_CHARS)}…` : text
  }))

  return {
    ...described,
    kind: 'text',
    lines,
    truncated: endIndex < allLines.length || !readWholeFile
  }
}

/** Whether handing this path to the OS default application is considered safe. */
export function isSafeToOpen(absPath: string, isDirectory: boolean, mode?: number): boolean {
  // Bundles such as `Foo.app` are directories that would launch, so check extensions first.
  if (UNSAFE_OPEN_EXTENSIONS.has(getFileExtension(absPath))) return false
  if (isDirectory) return true
  // Files with any executable bit would be run by Terminal when opened.
  if (mode !== undefined && (mode & 0o111) !== 0) return false
  return true
}
