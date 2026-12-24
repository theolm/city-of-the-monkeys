import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, ArrowUp, Shield, ShieldOff, Square } from 'lucide-react'
import type { HarnessStatus, PermissionMode } from '@shared/types'
import { useAppStore } from '@/store/app-store'
import { cn } from '@/lib/cn'

type ChatComposerProps = {
  harness: HarnessStatus | undefined
  permissionMode: PermissionMode
  isRunning: boolean
  onSend: (text: string) => void
  onStop: () => void
  onTogglePermissionMode: (mode: PermissionMode) => void
}

export function ChatComposer({
  harness,
  permissionMode,
  isRunning,
  onSend,
  onStop,
  onTogglePermissionMode
}: ChatComposerProps): React.JSX.Element {
  const [draft, setDraft] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const composerDraftInjection = useAppStore((s) => s.composerDraftInjection)
  const lastInjectedId = useRef<number>(0)

  useEffect(() => {
    if (!composerDraftInjection || composerDraftInjection.id === lastInjectedId.current) return
    lastInjectedId.current = composerDraftInjection.id
    setDraft((prev) => (prev ? `${prev}\n${composerDraftInjection.text}` : composerDraftInjection.text))
    requestAnimationFrame(() => {
      const el = textareaRef.current
      if (!el) return
      el.style.height = 'auto'
      el.style.height = `${Math.min(el.scrollHeight, 180)}px`
      el.focus()
      el.setSelectionRange(el.value.length, el.value.length)
    })
  }, [composerDraftInjection])

  const canSend = draft.trim().length > 0 && !isRunning && Boolean(harness?.installed)

  const submit = (): void => {
    if (!canSend) return
    const text = draft
    setDraft('')
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
    }
    onSend(text)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      submit()
    }
  }

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>): void => {
    setDraft(e.target.value)
    const el = e.target
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`
  }

  return (
    <div className="px-6 pb-4 pt-2">
      <div className="mx-auto max-w-[var(--chat-content-max-width)]">
        {harness && !harness.installed && (
          <div className="mb-2 flex items-center gap-2 rounded-lg border border-agent-question/35 bg-agent-question/10 px-3 py-2 text-xs text-agent-question">
            <AlertTriangle className="size-3.5 shrink-0" />
            <span>
              O CLI <code className="font-mono">{harness.binaryName}</code> ({harness.label}) não foi encontrado no PATH. Instale e autentique-o na máquina, depois clique em atualizar na sidebar.
            </span>
          </div>
        )}

        <div className="rounded-xl border border-chat-composer-border bg-chat-composer-surface shadow-xs transition-colors focus-within:border-ring">
          <textarea
            ref={textareaRef}
            rows={1}
            value={draft}
            onChange={handleInput}
            onKeyDown={handleKeyDown}
            disabled={!harness?.installed}
            placeholder={
              harness?.installed
                ? `Pergunte algo ao ${harness.label}... (Enter para enviar, Shift+Enter para nova linha)`
                : `CLI ${harness?.binaryName ?? ''} indisponível`
            }
            className="scrollbar-sleek block max-h-44 w-full resize-none bg-transparent px-3.5 pt-3 pb-2 text-sm text-chat-foreground-strong placeholder:text-chat-foreground-faint focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
          />

          <div className="flex items-center justify-between px-2.5 pb-2">
            {/* Permission mode pill */}
            <button
              type="button"
              onClick={() =>
                onTogglePermissionMode(permissionMode === 'ask' ? 'auto' : 'ask')
              }
              title={
                permissionMode === 'ask'
                  ? 'Modo Perguntar: solicita aprovação antes de executar ferramentas'
                  : 'Modo Auto-approve: aprova ferramentas automaticamente nesta sessão'
              }
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-2xs font-medium transition-colors',
                permissionMode === 'ask'
                  ? 'text-muted-foreground hover:bg-accent hover:text-foreground'
                  : 'bg-agent-question/15 text-agent-question hover:bg-agent-question/25'
              )}
            >
              {permissionMode === 'ask' ? (
                <>
                  <Shield className="size-3" />
                  <span>Aprovar ferramentas</span>
                </>
              ) : (
                <>
                  <ShieldOff className="size-3" />
                  <span>Auto-approve</span>
                </>
              )}
            </button>

            <div className="flex items-center gap-2">
              {harness && (
                <span className="text-3xs font-mono text-chat-foreground-faint">
                  {harness.label}
                </span>
              )}

              {isRunning ? (
                <button
                  type="button"
                  onClick={onStop}
                  title="Interromper turno"
                  className="inline-flex size-7 items-center justify-center rounded-lg bg-destructive text-destructive-foreground transition-opacity hover:opacity-90"
                >
                  <Square className="size-3 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={submit}
                  disabled={!canSend}
                  title="Enviar mensagem"
                  className="inline-flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <ArrowUp className="size-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
