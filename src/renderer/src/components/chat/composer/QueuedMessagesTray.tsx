import { ArrowUp, Clock, Paperclip, Pencil, Trash2 } from 'lucide-react'
import type { QueuedMessage } from '@shared/types'

type QueuedMessagesTrayProps = {
  items: QueuedMessage[]
  onEdit: (id: string) => void
  onSendNow: (id: string) => void
  onRemove: (id: string) => void
}

export function QueuedMessagesTray({
  items,
  onEdit,
  onSendNow,
  onRemove
}: QueuedMessagesTrayProps): React.JSX.Element | null {
  if (items.length === 0) return null

  return (
    <div className="mb-2 overflow-hidden rounded-xl border border-border bg-card/85 shadow-xs">
      <div className="flex items-center justify-between border-b border-border/70 px-3 py-1.5 text-3xs font-medium text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Clock className="size-3 text-primary" />
          <span>
            Queued ({items.length}) — sends automatically when the current turn finishes
          </span>
        </span>
      </div>
      <div className="divide-y divide-border/60">
        {items.map((item) => (
          <div
            key={item.id}
            className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs"
          >
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate text-chat-foreground">
                {item.text.trim() || '(Attachments only)'}
              </span>
              {item.attachments.length > 0 && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded bg-muted px-1.5 py-0.25 font-mono text-3xs text-muted-foreground">
                  <Paperclip className="size-2.5" />
                  {item.attachments.length}
                </span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                onClick={() => onEdit(item.id)}
                title="Edit in composer"
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-3xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <Pencil className="size-3" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                onClick={() => onSendNow(item.id)}
                title="Interrupt current turn and send now"
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-3xs font-medium text-primary transition-colors hover:bg-primary-soft"
              >
                <ArrowUp className="size-3" />
                <span>Send now</span>
              </button>
              <button
                type="button"
                onClick={() => onRemove(item.id)}
                title="Remove from queue"
                className="inline-flex size-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-destructive/15 hover:text-destructive"
              >
                <Trash2 className="size-3" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
