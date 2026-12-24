import { createHighlighterCore, type HighlighterCore } from 'shiki/core'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'
import { bundledLanguages, bundledLanguagesInfo } from 'shiki/langs'

/**
 * Lazily-created Shiki highlighter for chat code blocks.
 *
 * - Uses the pure JavaScript regex engine, so no WebAssembly is loaded and the renderer CSP
 *   does not need `wasm-unsafe-eval`.
 * - Languages load on demand (each grammar is its own lazy chunk).
 * - Output carries dual-theme CSS variables (`--shiki-light`, `--shiki-dark`, `--shiki-ink-*`),
 *   so `main.css` switches token colors for Light/Dark and every color scheme without
 *   re-highlighting.
 */

export const SHIKI_THEMES = {
  light: 'github-light',
  dark: 'github-dark',
  'ink-light': 'min-light',
  'ink-dark': 'min-dark'
} as const

const MAX_HIGHLIGHT_CHARS = 120_000
const CACHE_LIMIT = 200

let highlighterPromise: Promise<HighlighterCore> | null = null
const loadingLanguages = new Map<string, Promise<boolean>>()
const htmlCache = new Map<string, string>()

const LANGUAGE_LABELS = new Map<string, string>()
for (const info of bundledLanguagesInfo) {
  LANGUAGE_LABELS.set(info.id, info.name)
  for (const alias of info.aliases ?? []) LANGUAGE_LABELS.set(alias, info.name)
}

const EXTRA_ALIASES: Record<string, string> = {
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  console: 'shellsession',
  plaintext: 'text',
  txt: 'text',
  plain: 'text'
}

function getHighlighter(): Promise<HighlighterCore> {
  if (!highlighterPromise) {
    highlighterPromise = createHighlighterCore({
      themes: [
        import('shiki/themes/github-light.mjs'),
        import('shiki/themes/github-dark.mjs'),
        import('shiki/themes/min-light.mjs'),
        import('shiki/themes/min-dark.mjs')
      ],
      langs: [],
      engine: createJavaScriptRegexEngine({ forgiving: true })
    })
  }
  return highlighterPromise
}

export function normalizeLanguage(lang: string | undefined): string {
  const lower = (lang ?? '').trim().toLowerCase()
  return EXTRA_ALIASES[lower] ?? lower
}

export function getLanguageLabel(lang: string | undefined): string {
  const raw = (lang ?? '').trim()
  if (!raw) return 'Text'
  return LANGUAGE_LABELS.get(normalizeLanguage(raw)) ?? raw
}

function isBundledLanguage(lang: string): lang is keyof typeof bundledLanguages {
  return Object.prototype.hasOwnProperty.call(bundledLanguages, lang)
}

async function ensureLanguage(highlighter: HighlighterCore, lang: string): Promise<boolean> {
  if (highlighter.getLoadedLanguages().includes(lang)) return true
  if (!isBundledLanguage(lang)) return false
  let pending = loadingLanguages.get(lang)
  if (!pending) {
    pending = highlighter
      .loadLanguage(bundledLanguages[lang])
      .then(() => true)
      .catch(() => false)
    loadingLanguages.set(lang, pending)
  }
  return pending
}

function remember(key: string, html: string): void {
  htmlCache.set(key, html)
  if (htmlCache.size > CACHE_LIMIT) {
    const oldest = htmlCache.keys().next().value
    if (oldest !== undefined) htmlCache.delete(oldest)
  }
}

export function getCachedHighlight(code: string, lang: string | undefined): string | undefined {
  return htmlCache.get(`${normalizeLanguage(lang)}\u0000${code}`)
}

/**
 * Highlights code to HTML. Returns `null` when the language is unknown or the code is too
 * large, in which case callers render plain text. Shiki escapes all code content.
 */
export async function highlightCode(code: string, lang: string | undefined): Promise<string | null> {
  const normalized = normalizeLanguage(lang)
  if (!normalized || normalized === 'text' || code.length > MAX_HIGHLIGHT_CHARS) return null

  const key = `${normalized}\u0000${code}`
  const cached = htmlCache.get(key)
  if (cached) return cached

  const highlighter = await getHighlighter()
  if (!(await ensureLanguage(highlighter, normalized))) return null

  const html = highlighter.codeToHtml(code, {
    lang: normalized,
    themes: SHIKI_THEMES,
    defaultColor: false
  })
  remember(key, html)
  return html
}
