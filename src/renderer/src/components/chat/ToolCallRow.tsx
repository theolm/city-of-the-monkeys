import { useState } from 'react'
import { CheckCircle2, ChevronDown, ChevronRight, Loader2, Terminal, XCircle } from 'lucide-react'
import type { ToolCallRecord } from '@shared/types'

export function ToolCallRow({ tool }: { tool: ToolCallRecord }): React.JSX.Element {
  const [expanded, setExpanded] = useState(false)
  const hasDetails = Boolean(tool.input || tool.output)

  return (
    <div className="rounded-lg border border-border bg-chat-code-surface/60 text-xs">
      <button
        type="button"
        onClick={() => hasDetails && setExpanded((v) => !v)}
        className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left transition-colors hover:bg-accent/30"
      >
        {tool.status === 'running' ? (
          <Loader2 className="size-3.5 shrink-0 animate-spin text-agent-working" />
        ) : tool.status === 'completed' ? (
          <CheckCircle2 className="size-3.5 shrink-0 text-status-success" />
        ) : (
          <XCircle className="size-3.5 shrink-0 text-destructive" />
        )}

        <Terminal className="size-3 shrink-0 text-chat-foreground-faint" />
        <span className="min-w-0 flex-1 truncate font-medium text-chat-foreground">
          {tool.title}
        </span>

        {hasDetails &&
          (expanded ? (
            <ChevronDown className="size-3.5 shrink-0 text-chat-foreground-faint" />
          ) : (
            <ChevronRight className="size-3.5 shrink-0 text-chat-foreground-faint" />
          ))}
      </button>

      {expanded && hasDetails && (
        <div className="space-y-2 border-t border-border px-3 py-2 font-mono text-chat-code">
          {tool.input && (
            <div>
              <div className="mb-1 font-sans text-3xs font-semibold uppercase tracking-wider text-chat-foreground-faint">
                Input
              </div>
              <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded bg-background/50 p-2 text-chat-foreground">
                {tool.input}
              </pre>
            </div>
          )}
          {tool.output && (
            <div>
              <div className="mb-1 font-sans text-3xs font-semibold uppercase tracking-wider text-chat-foreground-faint">
                Output
              </div>
              <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded bg-background/50 p-2 text-chat-foreground-faint">
                {tool.output}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
