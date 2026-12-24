import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Copy } from 'lucide-react'

/** Copies text to the clipboard and exposes a transient "copied" flag for feedback. */
export function useCopyFeedback(timeoutMs = 1500): {
  copied: boolean
  copy: (text: string) => Promise<void>
} {
  const [copied, setCopied] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    },
    []
  )

  const copy = useCallback(
    async (text: string) => {
      try {
        await navigator.clipboard.writeText(text)
        setCopied(true)
        if (timerRef.current) clearTimeout(timerRef.current)
        timerRef.current = setTimeout(() => setCopied(false), timeoutMs)
      } catch {
        setCopied(false)
      }
    },
    [timeoutMs]
  )

  return { copied, copy }
}

export function CopyButton({
  text,
  label = 'Copy',
  className
}: {
  text: string
  label?: string
  className?: string
}): React.JSX.Element {
  const { copied, copy } = useCopyFeedback()
  return (
    <button
      type="button"
      onClick={() => void copy(text)}
      title={copied ? 'Copied' : label}
      className={
        className ??
        'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-3xs font-medium text-chat-foreground-faint transition-colors hover:bg-accent hover:text-chat-foreground'
      }
    >
      {copied ? <Check className="size-3 text-status-success" /> : <Copy className="size-3" />}
      <span>{copied ? 'Copied' : label}</span>
    </button>
  )
}
