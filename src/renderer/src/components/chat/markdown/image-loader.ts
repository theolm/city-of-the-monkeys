import type { LoadedChatImage } from '@shared/types'

const CACHE_LIMIT = 120
const cache = new Map<string, Promise<LoadedChatImage>>()

/**
 * Loads an image referenced from chat Markdown. `data:` URLs pass through; local paths and
 * remote http(s) URLs are read by the main process and returned as data URLs so the
 * renderer CSP (`img-src 'self' data:`) never has to be relaxed.
 */
export function loadChatImage(sessionId: string | null, src: string): Promise<LoadedChatImage> {
  if (/^data:image\//i.test(src)) {
    return Promise.resolve({ dataUrl: src })
  }
  const key = `${sessionId ?? ''}\u0000${src}`
  const existing = cache.get(key)
  if (existing) return existing

  const pending = window.api.loadChatImage(sessionId, src)
  cache.set(key, pending)
  pending.catch(() => cache.delete(key))
  if (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
  return pending
}

/** Converts any displayable image URL to a PNG data URL (for clipboard copy). */
export async function rasterizeToPng(src: string): Promise<string> {
  if (/^data:image\/(png|jpe?g);base64,/i.test(src)) return src
  const img = new Image()
  img.decoding = 'async'
  img.src = src
  await img.decode()
  const width = img.naturalWidth || 1200
  const height = img.naturalHeight || 800
  const scale = Math.min(4, Math.max(1, 1600 / Math.max(width, height)))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is not available')
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/png')
}

export function errorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  // Strip Electron's "Error invoking remote method 'x': Error: " prefix.
  return raw.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, '')
}
