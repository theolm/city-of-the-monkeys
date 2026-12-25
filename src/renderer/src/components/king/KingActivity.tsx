import { useState } from 'react'
import { ChevronDown, ChevronRight, CheckCheck, Loader2, CircleAlert } from 'lucide-react'
import type { ToolCallRecord } from '@shared/types'
import { ToolCallRow } from '../chat/ToolCallRow'

export function KingActivity({
  tools,
  live = false
}: {
  tools?: ToolCallRecord[]
  live?: boolean
}) {
  const [expanded, setExpanded] = useState<boolean>()
  if (!tools?.length) return null
  const running = tools.some((t) => t.status === 'running')
  const failed = tools.filter((t) => t.status === 'failed').length
  const open = expanded ?? (live || failed > 0)
  const Status = running ? Loader2 : failed ? CircleAlert : CheckCheck
  const Arrow = open ? ChevronDown : ChevronRight
  return (
    <div className="mb-3 space-y-1.5">
      <button
        className="flex w-full items-center gap-2 py-1 text-left text-xs text-muted-foreground hover:text-foreground"
        aria-expanded={open}
        onClick={() => setExpanded(!open)}
      >
        <Status
          className={
            'size-3.5 ' +
            (running
              ? 'animate-spin text-agent-working'
              : failed
                ? 'text-destructive'
                : 'text-status-success')
          }
        />
        <span>
          {tools.length} tool {tools.length === 1 ? 'call' : 'calls'}
          {failed ? ' · ' + failed + ' failed' : ''}
        </span>
        <Arrow className="size-3.5" />
      </button>
      {open && tools.map((t) => <ToolCallRow key={t.id} tool={t} />)}
    </div>
  )
}
