import { useMemo } from 'react'
import { FileDiff } from 'lucide-react'
import type { ToolCallRecord } from '@shared/types'
import { buildTurnDiffRollup } from '@/lib/chat/tool-helpers'
import { useAppStore } from '@/store/app-store'

type TurnDiffRollupProps = {
  tools?: ToolCallRecord[]
}

/**
 * Compact clickable summary of files modified during an assistant turn.
 * Clicking a file opens it directly in the Git Diff side panel.
 */
export function TurnDiffRollup({ tools }: TurnDiffRollupProps): React.JSX.Element | null {
  const openChangesForFile = useAppStore((s) => s.openChangesForFile)
  const files = useMemo(() => buildTurnDiffRollup(tools), [tools])

  if (files.length === 0) return null

  const totalAdd = files.reduce((sum, f) => sum + f.additions, 0)
  const totalDel = files.reduce((sum, f) => sum + f.deletions, 0)

  return (
    <div className="rounded-lg border border-border bg-card/65 px-3 py-2 text-2xs">
      <div className="mb-1.5 flex items-center justify-between gap-2 text-3xs font-medium text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <FileDiff className="size-3 text-primary" />
          <span>
            {files.length} {files.length === 1 ? 'file' : 'files'} changed in this turn
          </span>
        </span>
        <span className="flex items-center gap-1.5 font-mono">
          {totalAdd > 0 && <span className="text-status-success">+{totalAdd}</span>}
          {totalDel > 0 && <span className="text-destructive">-{totalDel}</span>}
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {files.map((file) => (
          <button
            key={file.filePath}
            type="button"
            onClick={() => openChangesForFile(file.filePath)}
            title={`Open ${file.filePath} in Diff panel`}
            className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-border bg-background/80 px-2 py-0.5 font-mono text-3xs text-foreground transition-colors hover:border-primary/50 hover:bg-accent"
          >
            <span className="truncate">{file.filePath}</span>
            {file.additions > 0 && (
              <span className="shrink-0 text-status-success">+{file.additions}</span>
            )}
            {file.deletions > 0 && (
              <span className="shrink-0 text-destructive">-{file.deletions}</span>
            )}
          </button>
        ))}
      </div>
    </div>
  )
}
