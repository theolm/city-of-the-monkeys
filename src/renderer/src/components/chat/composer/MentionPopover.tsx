import { useEffect, useRef } from 'react'
import { FileCode2, Image as ImageIcon, Loader2 } from 'lucide-react'
import { isImagePath } from '@shared/file-links'
import { cn } from '@/lib/cn'

type MentionPopoverProps = {
  files: string[]
  loading: boolean
  activeIndex: number
  onSelect: (filePath: string) => void
  onHover: (index: number) => void
}

export function MentionPopover({
  files,
  loading,
  activeIndex,
  onSelect,
  onHover
}: MentionPopoverProps): React.JSX.Element {
  const listRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const activeEl = listRef.current?.children[activeIndex] as HTMLElement | undefined
    activeEl?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  return (
    <div
      role="listbox"
      aria-label="Mention a repository file"
      className="absolute right-0 bottom-full left-0 z-40 mb-1.5 overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-float"
    >
      <div className="flex items-center justify-between border-b border-border bg-card/60 px-3 py-1.5 text-3xs text-muted-foreground">
        <span>Mention file</span>
        <span className="font-mono opacity-80">↑↓ navigate · Enter insert · Esc close</span>
      </div>

      <div ref={listRef} className="scrollbar-sleek max-h-56 overflow-y-auto p-1">
        {loading && files.length === 0 ? (
          <div className="flex items-center gap-2 px-2.5 py-3 text-xs text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" />
            <span>Indexing repository files…</span>
          </div>
        ) : files.length === 0 ? (
          <div className="px-2.5 py-3 text-xs text-muted-foreground">No matching files found.</div>
        ) : (
          files.map((filePath, idx) => {
            const slash = filePath.lastIndexOf('/')
            const base = slash >= 0 ? filePath.slice(slash + 1) : filePath
            const dir = slash >= 0 ? filePath.slice(0, slash) : ''
            const isImg = isImagePath(filePath)
            const selected = idx === activeIndex

            return (
              <button
                key={filePath}
                type="button"
                role="option"
                aria-selected={selected}
                onMouseDown={(e) => {
                  e.preventDefault()
                  onSelect(filePath)
                }}
                onMouseEnter={() => onHover(idx)}
                className={cn(
                  'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors',
                  selected ? 'bg-accent text-foreground' : 'text-foreground/85 hover:bg-accent/60'
                )}
              >
                {isImg ? (
                  <ImageIcon className="size-3.5 shrink-0 text-primary" />
                ) : (
                  <FileCode2 className="size-3.5 shrink-0 text-muted-foreground" />
                )}
                <span className="shrink-0 font-mono text-2xs font-medium">{base}</span>
                {dir && (
                  <span className="min-w-0 truncate font-mono text-3xs text-muted-foreground">
                    {dir}
                  </span>
                )}
              </button>
            )
          })
        )}
      </div>
    </div>
  )
}
