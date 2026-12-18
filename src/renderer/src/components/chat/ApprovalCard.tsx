import { ShieldAlert } from 'lucide-react'
import type { PendingPermissionRequest } from '@shared/types'
import { cn } from '@/lib/cn'

type ApprovalCardProps = {
  request: PendingPermissionRequest
  onRespond: (requestId: string, optionId: string) => void
}

export function ApprovalCard({ request, onRespond }: ApprovalCardProps): React.JSX.Element {
  return (
    <div className="rounded-xl border border-agent-question/40 bg-card p-3.5 shadow-xs">
      <div className="flex items-start gap-2.5">
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-agent-question" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-foreground">{request.title}</span>
            {request.toolName && (
              <span className="rounded-full border border-border bg-muted px-2 py-0.5 font-mono text-3xs text-muted-foreground">
                {request.toolName}
              </span>
            )}
          </div>

          {request.description && (
            <p className="mt-1 text-xs text-muted-foreground">{request.description}</p>
          )}

          {request.inputPreview && (
            <pre className="mt-2 max-h-44 overflow-auto whitespace-pre-wrap rounded-md border border-border bg-chat-code-surface p-2 font-mono text-chat-code text-chat-foreground">
              {request.inputPreview}
            </pre>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {request.options.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onRespond(request.requestId, opt.id)}
                className={cn(
                  'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                  opt.kind === 'allow_once' &&
                    'bg-primary text-primary-foreground hover:opacity-90',
                  opt.kind === 'allow_session' &&
                    'border border-border bg-secondary text-secondary-foreground hover:bg-accent',
                  opt.kind === 'deny' &&
                    'border border-border bg-transparent text-muted-foreground hover:bg-destructive/10 hover:text-destructive'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
