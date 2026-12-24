import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import type { ChatMessage } from '@shared/types'

function formatElapsed(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return minutes > 0
    ? `${minutes}:${seconds.toString().padStart(2, '0')}`
    : `${seconds}s`
}

function describeActivity(msg: ChatMessage): string {
  const activeTool = [...(msg.toolCalls ?? [])].reverse().find((t) => t.status === 'running')
  if (activeTool) {
    return activeTool.title
  }
  if (msg.thinking && !msg.content) {
    return 'Thinking…'
  }
  if (msg.content) {
    return 'Writing response…'
  }
  return 'Working…'
}

export function TurnActivityLine({ message }: { message: ChatMessage }): React.JSX.Element | null {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!message.streaming) return
    const interval = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(interval)
  }, [message.streaming])

  if (!message.streaming) return null

  const label = describeActivity(message)
  const elapsed = formatElapsed(now - message.createdAt)

  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-border/80 bg-card/75 px-2.5 py-1 text-2xs text-chat-foreground-faint">
      <Loader2 className="size-3 shrink-0 animate-spin text-agent-working" />
      <span className="max-w-[320px] truncate font-medium text-chat-foreground/90">{label}</span>
      <span className="font-mono text-3xs opacity-75">{elapsed}</span>
    </div>
  )
}
