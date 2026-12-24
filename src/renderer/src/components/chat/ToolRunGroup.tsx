import { useMemo, useState } from 'react'
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Layers,
  Loader2,
  XCircle
} from 'lucide-react'
import type { ToolCallRecord } from '@shared/types'
import { summarizeToolRun } from '@/lib/chat/tool-helpers'
import { ToolCallRow } from './ToolCallRow'

type ToolRunGroupProps = {
  tools: ToolCallRecord[]
}

/**
 * Collapses multi-tool turns into a single scannable Work Run summary card
 * (e.g. `Read 4 files · Searched 2 patterns · Ran 1 command`) with one-click expansion.
 * Single tool calls render directly via `ToolCallRow`.
 */
export function ToolRunGroup({ tools }: ToolRunGroupProps): React.JSX.Element | null {
  const [expanded, setExpanded] = useState(false)

  const summary = useMemo(() => summarizeToolRun(tools), [tools])
  const runningCount = tools.filter((t) => t.status === 'running').length
  const failedCount = tools.filter((t) => t.status === 'failed').length

  if (tools.length === 0) return null
  if (tools.length === 1) {
    return <ToolCallRow tool={tools[0]} />
  }

  return (
    <div className="rounded-xl border border-border bg-chat-code-surface/50">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-accent/35"
      >
        {runningCount > 0 ? (
          <Loader2 className="size-3.5 shrink-0 animate-spin text-agent-working" />
        ) : failedCount > 0 ? (
          <XCircle className="size-3.5 shrink-0 text-destructive" />
        ) : (
          <CheckCircle2 className="size-3.5 shrink-0 text-status-success" />
        )}

        <Layers className="size-3 shrink-0 text-chat-foreground-faint" />

        <span className="min-w-0 flex-1 truncate font-medium text-chat-foreground">
          {summary}
        </span>

        <span className="shrink-0 rounded-full border border-border bg-background/70 px-1.5 py-0.25 font-mono text-3xs text-muted-foreground">
          {tools.length}
        </span>

        {expanded ? (
          <ChevronDown className="size-3.5 shrink-0 text-chat-foreground-faint" />
        ) : (
          <ChevronRight className="size-3.5 shrink-0 text-chat-foreground-faint" />
        )}
      </button>

      {expanded && (
        <div className="space-y-1.5 border-t border-border/80 p-2">
          {tools.map((tool) => (
            <ToolCallRow key={tool.id} tool={tool} />
          ))}
        </div>
      )}
    </div>
  )
}
