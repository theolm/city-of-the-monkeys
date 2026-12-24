import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Quote } from 'lucide-react'

type QuotePopoverState = {
  text: string
  left: number
  top: number
}

function closestAssistantMessage(node: Node | null): Element | null {
  const el = node instanceof Element ? node : node?.parentElement ?? null
  return el?.closest('[data-assistant-message="true"]') ?? null
}

type SelectionQuotePopoverProps = {
  containerRef: React.RefObject<HTMLElement | null>
  onQuote: (text: string) => void
}

/**
 * Floating "Quote in chat" button that appears above selected text inside an assistant
 * response, letting the user quote that exact excerpt into the composer.
 */
export function SelectionQuotePopover({
  containerRef,
  onQuote
}: SelectionQuotePopoverProps): React.JSX.Element | null {
  const [popover, setPopover] = useState<QuotePopoverState | null>(null)

  const updateFromSelection = useCallback(() => {
    const container = containerRef.current
    if (!container) {
      setPopover(null)
      return
    }
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      setPopover(null)
      return
    }

    const text = sel.toString().trim()
    if (!text) {
      setPopover(null)
      return
    }

    const anchorMsg = closestAssistantMessage(sel.anchorNode)
    const focusMsg = closestAssistantMessage(sel.focusNode)
    if (!anchorMsg || !focusMsg || !container.contains(anchorMsg) || !container.contains(focusMsg)) {
      setPopover(null)
      return
    }

    const rect = sel.getRangeAt(0).getBoundingClientRect()
    if (rect.width === 0 && rect.height === 0) {
      setPopover(null)
      return
    }

    const margin = 12
    const left = Math.max(margin, Math.min(window.innerWidth - margin, rect.left + rect.width / 2))
    const top = Math.max(56, rect.top - 8)
    setPopover({ text, left, top })
  }, [containerRef])

  useEffect(() => {
    const onSelectionChange = (): void => updateFromSelection()
    const onScroll = (): void => setPopover(null)

    document.addEventListener('selectionchange', onSelectionChange)
    window.addEventListener('resize', onScroll)
    const container = containerRef.current
    container?.addEventListener('scroll', onScroll, { passive: true })

    return () => {
      document.removeEventListener('selectionchange', onSelectionChange)
      window.removeEventListener('resize', onScroll)
      container?.removeEventListener('scroll', onScroll)
    }
  }, [containerRef, updateFromSelection])

  if (!popover) return null

  return createPortal(
    <div
      style={{
        left: popover.left,
        top: popover.top,
        transform: 'translate(-50%, -100%)'
      }}
      className="app-no-drag fixed z-[85]"
    >
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          onQuote(popover.text)
          window.getSelection()?.removeAllRanges()
          setPopover(null)
        }}
        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-float px-2.5 py-1 text-2xs font-medium text-foreground shadow-float transition-colors hover:bg-accent"
      >
        <Quote className="size-3 text-primary" />
        <span>Quote in chat</span>
      </button>
    </div>,
    document.body
  )
}
