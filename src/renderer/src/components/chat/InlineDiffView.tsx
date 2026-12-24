import { FileDiff } from 'lucide-react'
import type { ExtractedToolDiff } from '@/lib/chat/tool-helpers'
import { useAppStore } from '@/store/app-store'
import { cn } from '@/lib/cn'

type InlineDiffViewProps = {
  diff: ExtractedToolDiff
  maxLines?: number
}

export function InlineDiffView({ diff, maxLines = 120 }: InlineDiffViewProps): React.JSX.Element {
  const openChangesForFile = useAppStore((s) => s.openChangesForFile)
  const visibleLines = diff.lines.slice(0, maxLines)
  const hiddenCount = diff.lines.length - visibleLines.length

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-background/70">
      <div className="flex items-center justify-between gap-2 border-b border-border bg-card/60 px-2.5 py-1">
        <button
          type="button"
          onClick={() => openChangesForFile(diff.filePath)}
          title="Open in Git Diff panel"
          className="inline-flex min-w-0 items-center gap-1.5 font-mono text-3xs font-medium text-foreground transition-colors hover:text-primary"
        >
          <FileDiff className="size-3 shrink-0 text-muted-foreground" />
          <span className="truncate">{diff.filePath}</span>
        </button>
        <div className="flex shrink-0 items-center gap-1.5 font-mono text-3xs">
          {diff.additions > 0 && <span className="text-status-success">+{diff.additions}</span>}
          {diff.deletions > 0 && <span className="text-destructive">-{diff.deletions}</span>}
        </div>
      </div>

      <div className="scrollbar-sleek max-h-64 overflow-auto font-mono text-[11px] leading-[17px]">
        {visibleLines.map((line, i) => (
          <div
            key={i}
            className={cn(
              'flex px-2.5 whitespace-pre',
              line.type === 'add' && 'bg-status-success/12 text-status-success',
              line.type === 'del' && 'bg-destructive/12 text-destructive',
              line.type === 'hunk' && 'bg-muted/60 py-0.5 text-muted-foreground',
              line.type === 'context' && 'text-chat-foreground-faint'
            )}
          >
            <span className="mr-2 w-3 shrink-0 select-none opacity-75">
              {line.type === 'add' ? '+' : line.type === 'del' ? '-' : line.type === 'hunk' ? '@' : ' '}
            </span>
            <span>{line.text || ' '}</span>
          </div>
        ))}
        {hiddenCount > 0 && (
          <div className="border-t border-border/60 px-2.5 py-1 text-3xs text-muted-foreground">
            … {hiddenCount} more lines (click filename to view full diff)
          </div>
        )}
      </div>
    </div>
  )
}
