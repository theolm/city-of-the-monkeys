import { memo, useEffect, useRef, useState } from 'react'
import { getCachedHighlight, getLanguageLabel, highlightCode } from '@/lib/shiki'
import { CopyButton } from './CopyButton'
import { useBlockLive } from './markdown-context'

/** While streaming, re-highlight at most this often so each delta does not re-tokenize. */
const LIVE_HIGHLIGHT_THROTTLE_MS = 160

type CodeBlockProps = {
  code: string
  lang?: string
}

type HighlightResult = { code: string; lang?: string; html: string }

/** Fenced code block with a language header, copy button, and Shiki highlighting. */
export const CodeBlock = memo(function CodeBlock({ code, lang }: CodeBlockProps): React.JSX.Element {
  const live = useBlockLive()
  const [result, setResult] = useState<HighlightResult | null>(() => {
    const html = getCachedHighlight(code, lang)
    return html ? { code, lang, html } : null
  })
  const latestRef = useRef({ code, lang })
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mountedRef = useRef(true)
  latestRef.current = { code, lang }

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  useEffect(() => {
    const cached = getCachedHighlight(code, lang)
    if (cached) {
      setResult({ code, lang, html: cached })
      return
    }

    const highlightLatest = (): void => {
      const target = latestRef.current
      void highlightCode(target.code, target.lang)
        .then((html) => {
          if (mountedRef.current && html) setResult({ ...target, html })
        })
        .catch(() => undefined)
    }

    if (!live) {
      highlightLatest()
      return
    }
    if (!timerRef.current) {
      timerRef.current = setTimeout(() => {
        timerRef.current = null
        highlightLatest()
      }, LIVE_HIGHLIGHT_THROTTLE_MS)
    }
  }, [code, lang, live])

  // While streaming, keep showing the last highlight (it catches up within a frame or two)
  // instead of flickering back to plain text on every delta.
  const usable = result && result.lang === lang && (result.code === code || live) ? result : null

  return (
    <div className="chat-code-block">
      <div className="chat-code-header">
        <span className="chat-code-lang">{getLanguageLabel(lang)}</span>
        <CopyButton text={code} />
      </div>
      {usable ? (
        <div className="chat-code-body" dangerouslySetInnerHTML={{ __html: usable.html }} />
      ) : (
        <div className="chat-code-body">
          <pre className="shiki-plain">
            <code>{code}</code>
          </pre>
        </div>
      )}
    </div>
  )
})
