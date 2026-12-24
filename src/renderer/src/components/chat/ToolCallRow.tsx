import { useMemo, useState } from 'react'
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  FilePenLine,
  FileText,
  Loader2,
  Plug,
  Search,
  Terminal,
  Wrench,
  XCircle
} from 'lucide-react'
import type { ToolCallRecord } from '@shared/types'
import {
  classifyTool,
  extractToolDiff,
  type ToolCategory
} from '@/lib/chat/tool-helpers'
import { InlineDiffView } from './InlineDiffView'

const CATEGORY_ICON: Record<ToolCategory, React.ComponentType<{ className?: string }>> = {
  read: FileText,
  edit: FilePenLine,
  shell: Terminal,
  search: Search,
  mcp: Plug,
  other: Wrench
}

export function ToolCallRow({
  tool,
  defaultExpanded = false
}: {
  tool: ToolCallRecord
  defaultExpanded?: boolean
}): React.JSX.Element {
  const [expanded, setExpanded] = useState(defaultExpanded)
  const [showRaw, setShowRaw] = useState(false)

  const category = useMemo(() => classifyTool(tool), [tool])
  const diff = useMemo(() => extractToolDiff(tool), [tool])
  const Icon = CATEGORY_ICON[category]
  const hasDetails = Boolean(diff || tool.input || tool.output)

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

        <Icon className="size-3 shrink-0 text-chat-foreground-faint" />

        <span className="min-w-0 flex-1 truncate font-medium text-chat-foreground">
          {tool.title}
        </span>

        {diff && (
          <span className="flex shrink-0 items-center gap-1 font-mono text-3xs">
            {diff.additions > 0 && <span className="text-status-success">+{diff.additions}</span>}
            {diff.deletions > 0 && <span className="text-destructive">-{diff.deletions}</span>}
          </span>
        )}

        {hasDetails &&
          (expanded ? (
            <ChevronDown className="size-3.5 shrink-0 text-chat-foreground-faint" />
          ) : (
            <ChevronRight className="size-3.5 shrink-0 text-chat-foreground-faint" />
          ))}
      </button>

      {expanded && hasDetails && (
        <div className="space-y-2 border-t border-border px-3 py-2">
          {diff && !showRaw ? (
            <div className="space-y-1.5">
              <InlineDiffView diff={diff} />
              {(tool.input || tool.output) && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowRaw(true)}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-3xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  >
                    <Code2 className="size-3" />
                    <span>View raw payload</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2 font-mono text-chat-code">
              {diff && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowRaw(false)}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-sans text-3xs text-primary transition-colors hover:bg-primary-soft"
                  >
                    <span>Back to inline diff</span>
                  </button>
                </div>
              )}
              {tool.input && (
                <div>
                  <div className="mb-1 font-sans text-3xs font-semibold uppercase tracking-wider text-chat-foreground-faint">
                    Input
                  </div>
                  <pre className="scrollbar-sleek max-h-48 overflow-auto whitespace-pre-wrap rounded bg-background/50 p-2 text-chat-foreground">
                    {tool.input}
                  </pre>
                </div>
              )}
              {tool.output && (
                <div>
                  <div className="mb-1 font-sans text-3xs font-semibold uppercase tracking-wider text-chat-foreground-faint">
                    Output
                  </div>
                  <pre className="scrollbar-sleek max-h-56 overflow-auto whitespace-pre-wrap rounded bg-background/50 p-2 text-chat-foreground-faint">
                    {tool.output}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
