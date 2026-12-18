import { useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { AlertCircle, ChevronDown, ChevronRight, Loader2, Sparkles } from 'lucide-react'
import type { ChatMessage, PendingPermissionRequest } from '@shared/types'
import { ToolCallRow } from './ToolCallRow'
import { ApprovalCard } from './ApprovalCard'

type MessageListProps = {
  messages: ChatMessage[]
  pendingPermissions: PendingPermissionRequest[]
  onRespondPermission: (requestId: string, optionId: string) => void
}

function ThinkingBlock({ text, streaming }: { text: string; streaming?: boolean }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <div className="mb-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-xs text-chat-foreground-faint transition-colors hover:bg-accent/30 hover:text-chat-foreground"
      >
        {open ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
        <span>{streaming ? 'Pensando...' : 'Raciocínio'}</span>
      </button>
      {open && (
        <div className="mt-1 whitespace-pre-wrap border-l-2 border-border pl-3 text-xs text-chat-foreground-faint">
          {text}
        </div>
      )}
    </div>
  )
}

export function MessageList({
  messages,
  pendingPermissions,
  onRespondPermission
}: MessageListProps): React.JSX.Element {
  const bottomRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, pendingPermissions.length])

  if (messages.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
        <div className="mb-3 flex size-10 items-center justify-center rounded-xl border border-border bg-card">
          <Sparkles className="size-4 text-muted-foreground" />
        </div>
        <h2 className="text-sm font-medium text-chat-foreground-strong">
          Pronto para conversar neste repositório
        </h2>
        <p className="mt-1 max-w-sm text-xs text-chat-foreground-faint">
          Envie uma mensagem abaixo. O harness escolhido rodará diretamente na pasta do projeto usando sua autenticação local.
        </p>
      </div>
    )
  }

  return (
    <div className="scrollbar-sleek flex-1 overflow-y-auto px-6 py-5">
      <div className="mx-auto max-w-[var(--chat-content-max-width)] space-y-5">
        {messages.map((msg) => {
          if (msg.role === 'user') {
            return (
              <div key={msg.id} className="flex justify-end">
                <div className="max-w-[85%] whitespace-pre-wrap rounded-xl border border-chat-user-border bg-chat-user-surface px-3.5 py-2.5 text-sm text-chat-foreground-strong">
                  {msg.content}
                </div>
              </div>
            )
          }

          return (
            <div key={msg.id} className="space-y-2.5">
              {msg.thinking && msg.thinking.trim().length > 0 && (
                <ThinkingBlock text={msg.thinking} streaming={msg.streaming && !msg.content} />
              )}

              {msg.toolCalls && msg.toolCalls.length > 0 && (
                <div className="space-y-1.5">
                  {msg.toolCalls.map((tool) => (
                    <ToolCallRow key={tool.id} tool={tool} />
                  ))}
                </div>
              )}

              {msg.content && (
                <div className="chat-prose">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                </div>
              )}

              {msg.streaming && !msg.content && (!msg.toolCalls || msg.toolCalls.length === 0) && (
                <div className="inline-flex items-center gap-2 text-xs text-chat-foreground-faint">
                  <Loader2 className="size-3.5 animate-spin text-agent-working" />
                  <span>Aguardando resposta...</span>
                </div>
              )}

              {msg.error && (
                <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                  <span className="whitespace-pre-wrap">{msg.error}</span>
                </div>
              )}
            </div>
          )
        })}

        {pendingPermissions.map((req) => (
          <ApprovalCard
            key={req.requestId}
            request={req}
            onRespond={onRespondPermission}
          />
        ))}

        <div ref={bottomRef} className="h-2" />
      </div>
    </div>
  )
}
