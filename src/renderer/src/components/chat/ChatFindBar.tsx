import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react'

const MARK_ATTR = 'data-chat-find-mark'

function clearMarks(root: HTMLElement | null): void {
  if (!root) return
  const marks = root.querySelectorAll(`mark[${MARK_ATTR}]`)
  marks.forEach((mark) => {
    const parent = mark.parentNode
    if (!parent) return
    parent.replaceChild(document.createTextNode(mark.textContent ?? ''), mark)
    parent.normalize()
  })
}

function highlightMatches(root: HTMLElement, query: string): HTMLElement[] {
  clearMarks(root)
  const q = query.trim().toLowerCase()
  if (!q) return []

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement
      if (!parent) return NodeFilter.FILTER_REJECT
      if (parent.closest('script, style, svg, button, input, textarea')) {
        return NodeFilter.FILTER_REJECT
      }
      if (!node.nodeValue || !node.nodeValue.toLowerCase().includes(q)) {
        return NodeFilter.FILTER_SKIP
      }
      return NodeFilter.FILTER_ACCEPT
    }
  })

  const textNodes: Text[] = []
  let current: Node | null
  while ((current = walker.nextNode())) {
    textNodes.push(current as Text)
  }

  const createdMarks: HTMLElement[] = []
  const qLen = q.length

  for (const textNode of textNodes) {
    const raw = textNode.nodeValue ?? ''
    const lower = raw.toLowerCase()
    let idx = lower.indexOf(q)
    if (idx < 0) continue

    const frag = document.createDocumentFragment()
    let cursor = 0

    while (idx >= 0) {
      if (idx > cursor) {
        frag.appendChild(document.createTextNode(raw.slice(cursor, idx)))
      }
      const mark = document.createElement('mark')
      mark.setAttribute(MARK_ATTR, 'true')
      mark.className = 'chat-find-match'
      mark.textContent = raw.slice(idx, idx + qLen)
      frag.appendChild(mark)
      createdMarks.push(mark)

      cursor = idx + qLen
      idx = lower.indexOf(q, cursor)
    }

    if (cursor < raw.length) {
      frag.appendChild(document.createTextNode(raw.slice(cursor)))
    }
    textNode.parentNode?.replaceChild(frag, textNode)
  }

  return createdMarks
}

type ChatFindBarProps = {
  containerRef: React.RefObject<HTMLElement | null>
  /** Changes when the transcript updates (e.g. session switch or message count) */
  contentKey: string
}

/**
 * Floating ⌘F in-conversation find bar with match highlighting and prev/next navigation.
 */
export function ChatFindBar({ containerRef, contentKey }: ChatFindBarProps): React.JSX.Element | null {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [matchCount, setMatchCount] = useState(0)
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const marksRef = useRef<HTMLElement[]>([])

  const focusMatch = useCallback((index: number) => {
    const marks = marksRef.current
    if (marks.length === 0) return
    const safeIdx = ((index % marks.length) + marks.length) % marks.length
    marks.forEach((m, i) => {
      m.classList.toggle('chat-find-match-active', i === safeIdx)
    })
    setActiveIndex(safeIdx)
    marks[safeIdx]?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [])

  const close = useCallback(() => {
    setOpen(false)
    setQuery('')
    setMatchCount(0)
    setActiveIndex(0)
    clearMarks(containerRef.current)
    marksRef.current = []
  }, [containerRef])

  // Global Cmd+F / Ctrl+F listener
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        setOpen(true)
        requestAnimationFrame(() => {
          inputRef.current?.focus()
          inputRef.current?.select()
        })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  // Re-run highlights when open, query, or transcript changes
  useEffect(() => {
    const root = containerRef.current
    if (!open || !root) {
      clearMarks(root)
      marksRef.current = []
      setMatchCount(0)
      setActiveIndex(0)
      return
    }
    const marks = highlightMatches(root, query)
    marksRef.current = marks
    setMatchCount(marks.length)
    if (marks.length > 0) {
      marks[0].classList.add('chat-find-match-active')
      setActiveIndex(0)
      marks[0].scrollIntoView({ block: 'center', behavior: 'smooth' })
    } else {
      setActiveIndex(0)
    }

    return () => {
      clearMarks(root)
    }
  }, [containerRef, open, query, contentKey])

  if (!open) return null

  return (
    <div className="app-no-drag absolute top-3 right-5 z-30 flex items-center gap-1.5 rounded-xl border border-border bg-float/95 px-2.5 py-1.5 shadow-float backdrop-blur-sm">
      <Search className="size-3.5 shrink-0 text-muted-foreground" />
      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            close()
          } else if (e.key === 'Enter') {
            e.preventDefault()
            focusMatch(e.shiftKey ? activeIndex - 1 : activeIndex + 1)
          }
        }}
        placeholder="Find in chat…"
        className="w-44 bg-transparent text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
      />
      <span className="min-w-10 text-right font-mono text-3xs text-muted-foreground">
        {query.trim() ? (matchCount > 0 ? `${activeIndex + 1}/${matchCount}` : '0/0') : ''}
      </span>
      <button
        type="button"
        disabled={matchCount === 0}
        onClick={() => focusMatch(activeIndex - 1)}
        title="Previous match (Shift+Enter)"
        className="inline-flex size-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-35"
      >
        <ChevronUp className="size-3.5" />
      </button>
      <button
        type="button"
        disabled={matchCount === 0}
        onClick={() => focusMatch(activeIndex + 1)}
        title="Next match (Enter)"
        className="inline-flex size-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-35"
      >
        <ChevronDown className="size-3.5" />
      </button>
      <button
        type="button"
        onClick={close}
        title="Close find bar (Esc)"
        className="inline-flex size-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <X className="size-3.5" />
      </button>
    </div>
  )
}
