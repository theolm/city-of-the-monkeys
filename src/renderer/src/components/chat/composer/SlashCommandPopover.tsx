import { useEffect, useRef } from 'react'
import { Sparkles, Terminal } from 'lucide-react'
import type { SlashCommandItem } from '@/lib/composer/slash-commands'
import { cn } from '@/lib/cn'

type SlashCommandPopoverProps = {
  items: SlashCommandItem[]
  activeIndex: number
  onSelect: (item: SlashCommandItem) => void
  onHover: (index: number) => void
}

export function SlashCommandPopover({
  items,
  activeIndex,
  onSelect,
  onHover
}: SlashCommandPopoverProps): React.JSX.Element {
  const listRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const activeEl = listRef.current?.children[activeIndex] as HTMLElement | undefined
    activeEl?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  return (
    <div
      role="listbox"
      aria-label="Slash commands and skills"
      className="absolute right-0 bottom-full left-0 z-40 mb-1.5 overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-float"
    >
      <div className="flex items-center justify-between border-b border-border bg-card/60 px-3 py-1.5 text-3xs text-muted-foreground">
        <span>Skills &amp; Commands</span>
        <span className="font-mono opacity-80">↑↓ navigate · Enter select · Esc close</span>
      </div>

      <div ref={listRef} className="scrollbar-sleek max-h-56 overflow-y-auto p-1">
        {items.length === 0 ? (
          <div className="px-2.5 py-3 text-xs text-muted-foreground">
            No matching skills or commands.
          </div>
        ) : (
          items.map((item, idx) => {
            const selected = idx === activeIndex
            return (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={selected}
                onMouseDown={(e) => {
                  e.preventDefault()
                  onSelect(item)
                }}
                onMouseEnter={() => onHover(idx)}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition-colors',
                  selected ? 'bg-accent text-foreground' : 'text-foreground/85 hover:bg-accent/60'
                )}
              >
                {item.kind === 'skill' ? (
                  <Sparkles className="size-3.5 shrink-0 text-primary" />
                ) : (
                  <Terminal className="size-3.5 shrink-0 text-muted-foreground" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-2xs font-semibold">/{item.name}</span>
                    {item.kind === 'skill' && item.skill && (
                      <span className="rounded bg-primary-soft px-1 py-0.25 text-[10px] font-medium text-primary">
                        {item.skill.source}
                      </span>
                    )}
                  </div>
                  <div className="truncate text-3xs text-muted-foreground">{item.description}</div>
                </div>
              </button>
            )
          })
        )}
      </div>
    </div>
  )
}
