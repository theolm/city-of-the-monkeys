import { hasUrlScheme } from '../../../../shared/file-links'

const SAFE_SCHEMES = new Set(['http', 'https', 'mailto', 'file'])
const DATA_IMAGE_RE = /^data:image\/(?:png|jpe?g|gif|webp|svg\+xml|bmp|avif|x-icon);base64,/i

/**
 * URL sanitizer for chat Markdown. Extends react-markdown's default policy with `file:` links,
 * scheme-less local paths, and base64 image data URLs (only for `src`). Anything else with a
 * scheme (e.g. `javascript:`) is dropped.
 */
export function chatUrlTransform(url: string, key: string): string {
  const trimmed = url.trim()
  if (!trimmed) return ''

  if (/^data:/i.test(trimmed)) {
    return key === 'src' && DATA_IMAGE_RE.test(trimmed) ? trimmed : ''
  }

  if (!hasUrlScheme(trimmed)) return trimmed

  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(trimmed)?.[1].toLowerCase() ?? ''
  return SAFE_SCHEMES.has(scheme) ? trimmed : ''
}
