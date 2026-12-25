import { UsageLabel } from '../workflow/Metrics'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowDown,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Quote,
  RotateCcw,
  Sparkles
} from 'lucide-react'
import type { ChatMessage, PendingPermissionRequest } from '@shared/types'
import { useAppStore } from '@/store/app-store'
import { quoteMarkdown } from '@/lib/markdown/quote'
import { ApprovalCard } from './ApprovalCard'
import { ChatMarkdown } from './markdown/ChatMarkdown'
import { useCopyFeedback } from './markdown/CopyButton'
import { SelectionQuotePopover } from './SelectionQuotePopover'
import { ToolRunGroup } from './ToolRunGroup'
import { TurnDiffRollup } from './TurnDiffRollup'
import { TurnActivityLine } from './TurnActivityLine'
import { ChatFindBar } from './ChatFindBar'

const BOTTOM_THRESHOLD_PX = 48

type MessageListProps = {
  sessionId?: string | null
  messages: ChatMessage[]
  pendingPermissions: PendingPermissionRequest[]
  isRunning?: boolean
  onRespondPermission: (requestId: string, optionId: string) => void
  onRetry?: (prompt: string, attachmentPaths?: string[]) => void
}

function formatMessageTime(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

function ThinkingBlock({ text, streaming }: { text: string; streaming?: boolean }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const lineCount = text.trim().split('\n').length

  return (
    <div className="rounded-lg border border-border/70 bg-card/45">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-1.5 px-2.5 py-1.5 text-left text-2xs text-chat-foreground-faint transition-colors hover:bg-accent/35 hover:text-chat-foreground"
      >
        {open ? <ChevronDown className="size-3 shrink-0" /> : <ChevronRight className="size-3 shrink-0" />}
        <Brain className={`size-3 shrink-0 ${streaming ? 'animate-pulse text-agent-working' : ''}`} />
        <span className="font-medium">{streaming ? 'Thinking…' : 'Reasoning'}</span>
        {!streaming && (
          <span className="ml-auto font-mono text-3xs opacity-70">
            {lineCount} {lineCount === 1 ? 'line' : 'lines'}
          </span>
        )}
      </button>
      {open && (
        <div className="scrollbar-sleek max-h-64 overflow-y-auto whitespace-pre-wrap border-t border-border/60 px-3 py-2 text-xs leading-relaxed text-chat-foreground-faint">
          {text}
        </div>
      )}
    </div>
  )
}

function MessageActionBar({
  markdown,
  timestamp,
  align = 'left',
  canRetry,
  retryDisabled,
  onQuote,
  onRetry
}: {
  markdown: string
  timestamp: number
  align?: 'left' | 'right'
  canRetry?: boolean
  retryDisabled?: boolean
  onQuote: () => void
  onRetry?: () => void
}): React.JSX.Element {
  const { copied, copy } = useCopyFeedback()
  const timeLabel = formatMessageTime(timestamp)
  const btnClass =
    'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-3xs font-medium text-chat-foreground-faint transition-colors hover:bg-accent hover:text-chat-foreground disabled:pointer-events-none disabled:opacity-40'

  return (
    <div
      className={`mt-1 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 ${
        align === 'right' ? 'justify-end' : 'justify-start'
      }`}
    >
      {align === 'right' && timeLabel && (
        <span className="mr-1 font-mono text-3xs text-chat-foreground-faint/75">{timeLabel}</span>
      )}
      {markdown.trim().length > 0 && (
        <>
          <button
            type="button"
            onClick={() => void copy(markdown)}
            title={copied ? 'Copied' : 'Copy Markdown'}
            className={btnClass}
          >
            {copied ? <Check className="size-3 text-status-success" /> : <Copy className="size-3" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          <button type="button" onClick={onQuote} title="Quote in composer" className={btnClass}>
            <Quote className="size-3" />
            <span>Quote</span>
          </button>
        </>
      )}
      {canRetry && onRetry && (
        <button
          type="button"
          onClick={onRetry}
          disabled={retryDisabled}
          title="Retry last prompt"
          className={btnClass}
        >
          <RotateCcw className="size-3" />
          <span>Retry</span>
        </button>
      )}
      {align === 'left' && timeLabel && (
        <span className="ml-1 font-mono text-3xs text-chat-foreground-faint/75">{timeLabel}</span>
      )}
    </div>
  )
}

function findPreviousUserPrompt(messages: ChatMessage[], index: number): ChatMessage | null {
  for (let i = index - 1; i >= 0; i -= 1) {
    if (messages[i].role === 'user' && messages[i].content.trim()) {
      return messages[i]
    }
  }
  return null
}

export function MessageList({
  sessionId,
  messages,
  pendingPermissions,
  isRunning = false,
  onRespondPermission,
  onRetry
}: MessageListProps): React.JSX.Element {
  const injectComposerDraft = useAppStore((s) => s.injectComposerDraft)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const isPinnedRef = useRef(true)
  const lastScrollTopRef = useRef(0)
  const lastSessionIdRef = useRef<string | undefined>(undefined)
  const lastUserMessageIdRef = useRef<string | undefined>(undefined)
  const [showScrollButton, setShowScrollButton] = useState(false)

  const currentSessionId = sessionId ?? messages[0]?.sessionId ?? null
  const lastMessage = messages[messages.length - 1]
  const isStreaming = Boolean(lastMessage?.streaming)
  const findContentKey = `${currentSessionId ?? ''}:${messages.length}:${lastMessage?.content.length ?? 0}`

  const handleQuoteText = useCallback(
    (text: string): void => {
      const formatted = quoteMarkdown(text)
      if (formatted) injectComposerDraft(formatted)
    },
    [injectComposerDraft]
  )

  const isNearBottom = (el: HTMLDivElement): boolean => {
    return el.scrollHeight - el.scrollTop - el.clientHeight <= BOTTOM_THRESHOLD_PX
  }

  const handleScroll = useCallback((): void => {
    const el = scrollRef.current
    if (!el) return

    const nearBottom = isNearBottom(el)
    const scrolledUp = el.scrollTop < lastScrollTopRef.current - 2
    lastScrollTopRef.current = el.scrollTop

    if (scrolledUp && !nearBottom) {
      isPinnedRef.current = false
      setShowScrollButton(true)
      return
    }

    if (nearBottom) {
      isPinnedRef.current = true
      setShowScrollButton(false)
    } else if (!isPinnedRef.current) {
      setShowScrollButton(true)
    }
  }, [])

  const handleWheel = useCallback((e: React.WheelEvent<HTMLDivElement>): void => {
    // Immediately release auto-scroll the moment the user scrolls upward
    if (e.deltaY < 0) {
      isPinnedRef.current = false
      const el = scrollRef.current
      if (el && !isNearBottom(el)) {
        setShowScrollButton(true)
      }
    }
  }, [])

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth'): void => {
    const el = scrollRef.current
    if (!el) return
    isPinnedRef.current = true
    setShowScrollButton(false)
    el.scrollTo({ top: el.scrollHeight, behavior })
    lastScrollTopRef.current = el.scrollHeight
  }, [])

  // Reset stickiness when switching sessions or when the user sends a new prompt
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return

    const sessionChanged = (currentSessionId ?? undefined) !== lastSessionIdRef.current
    lastSessionIdRef.current = currentSessionId ?? undefined

    const latestUserMsg = [...messages].reverse().find((m) => m.role === 'user')
    const sentNewUserMsg =
      Boolean(latestUserMsg?.id) && latestUserMsg?.id !== lastUserMessageIdRef.current
    if (latestUserMsg?.id) {
      lastUserMessageIdRef.current = latestUserMsg.id
    }

    if (sessionChanged || sentNewUserMsg) {
      isPinnedRef.current = true
      setShowScrollButton(false)
      el.scrollTop = el.scrollHeight
      lastScrollTopRef.current = el.scrollTop
      return
    }

    // Only auto-follow incoming streaming deltas/cards if the user is still pinned to the bottom
    if (isPinnedRef.current) {
      el.scrollTop = el.scrollHeight
      lastScrollTopRef.current = el.scrollTop
    } else if (!isNearBottom(el)) {
      setShowScrollButton(true)
    }
  }, [currentSessionId, messages, pendingPermissions.length])

  if (messages.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
        <div className="mb-3 flex size-10 items-center justify-center rounded-xl border border-border bg-card">
          <Sparkles className="size-4 text-muted-foreground" />
        </div>
        <h2 className="text-sm font-medium text-chat-foreground-strong">
          Ready to chat in this repository
        </h2>
        <p className="mt-1 max-w-sm text-xs text-chat-foreground-faint">
          Send a message below. The selected harness runs directly in the project directory using your local authentication.
        </p>
      </div>
    )
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <ChatFindBar containerRef={scrollRef} contentKey={findContentKey} />

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        onWheel={handleWheel}
        data-chat-transcript="true"
        className="scrollbar-sleek flex-1 overflow-y-auto px-6 py-5"
      >
        <div className="mx-auto max-w-[var(--chat-content-max-width)] space-y-5">
          {messages.map((msg, index) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="group flex flex-col items-end">
                  <div className="max-w-[85%] whitespace-pre-wrap rounded-xl border border-chat-user-border bg-chat-user-surface px-3.5 py-2.5 text-sm text-chat-foreground-strong">
                    {msg.content}
                  </div>
                  <MessageActionBar
                    markdown={msg.content}
                    timestamp={msg.createdAt}
                    align="right"
                    onQuote={() => handleQuoteText(msg.content)}
                  />
                </div>
              )
            }

            const retryPrompt = msg.error && onRetry ? findPreviousUserPrompt(messages, index) : null

            return (
              <div key={msg.id} className="group space-y-2.5" data-assistant-message="true">
                {msg.thinking && msg.thinking.trim().length > 0 && (
                  <ThinkingBlock text={msg.thinking} streaming={msg.streaming && !msg.content} />
                )}

                {msg.toolCalls && msg.toolCalls.length > 0 && (
                  <ToolRunGroup tools={msg.toolCalls} />
                )}

                {msg.content && (
                  <ChatMarkdown
                    content={msg.content}
                    sessionId={currentSessionId}
                    streaming={Boolean(msg.streaming)}
                  />
                )}

                {msg.streaming && <TurnActivityLine message={msg} />}

                {!msg.streaming && msg.toolCalls && msg.toolCalls.length > 0 && (
                  <TurnDiffRollup tools={msg.toolCalls} />
                )}

                {msg.error && (
                  <div className="flex items-start justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                      <span className="whitespace-pre-wrap">{msg.error}</span>
                    </div>
                    {retryPrompt && onRetry && (
                      <button
                        type="button"
                        disabled={isRunning}
                        onClick={() => onRetry(retryPrompt.content, retryPrompt.attachmentPaths)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-destructive/30 bg-background/70 px-2 py-0.5 text-3xs font-medium text-destructive transition-colors hover:bg-destructive/15 disabled:opacity-40"
                      >
                        <RotateCcw className="size-3" />
                        <span>Retry</span>
                      </button>
                    )}
                  </div>
                )}

                {!msg.streaming && <UsageLabel usage={msg.usage} />}
                {!msg.streaming && (msg.contextTokens != null || msg.sessionCostUsd != null) && (
                  <div className="text-2xs text-muted-foreground">
                    {msg.contextTokens != null && `${msg.contextTokens.toLocaleString()} context tokens`}
                    {msg.sessionCostUsd != null && <span className="ml-2">Session cost <UsageLabel usage={{ costUsd: msg.sessionCostUsd }} /></span>}
                  </div>
                )}
                {!msg.streaming && (msg.content || retryPrompt) && (
                  <MessageActionBar
                    markdown={msg.content}
                    timestamp={msg.createdAt}
                    canRetry={Boolean(retryPrompt)}
                    retryDisabled={isRunning}
                    onQuote={() => handleQuoteText(msg.content)}
                    onRetry={retryPrompt && onRetry ? () => onRetry(retryPrompt.content, retryPrompt.attachmentPaths) : undefined}
                  />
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

          <div className="h-2" />
        </div>
      </div>

      <SelectionQuotePopover containerRef={scrollRef} onQuote={handleQuoteText} />

      {showScrollButton && (
        <div className="pointer-events-none absolute right-0 bottom-3 left-0 flex justify-center px-6">
          <button
            type="button"
            onClick={() => scrollToBottom('smooth')}
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-border bg-float/95 px-3 py-1.5 text-2xs font-medium text-foreground shadow-soft backdrop-blur-sm transition-colors hover:bg-accent"
          >
            {pendingPermissions.length > 0 ? (
              <span className="size-1.5 rounded-full bg-agent-question" />
            ) : isStreaming ? (
              <span className="size-1.5 animate-pulse rounded-full bg-primary" />
            ) : null}
            <ArrowDown className="size-3" />
            <span>
              {pendingPermissions.length > 0
                ? 'Pending approval'
                : 'Jump to latest'}
            </span>
          </button>
        </div>
      )}
    </div>
  )
}
