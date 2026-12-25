import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowUp,
  ChevronDown,
  Clock,
  Cpu,
  FileCode2,
  Paperclip,
  Shield,
  ShieldOff,
  Square
} from 'lucide-react'
import type { HarnessStatus, PermissionMode } from '@shared/types'
import { useAppStore } from '@/store/app-store'
import { cn } from '@/lib/cn'
import { getHarnessModels } from '@/lib/models'
import {
  buildPromptWithAttachments,
  extractFileMentions,
  findActiveMention,
  fuzzyMatchFiles,
  insertMention,
  type ActiveMention
} from '@/lib/composer/composer-helpers'
import {
  buildSlashCommandList,
  filterSlashCommands,
  findActiveSlashCommand,
  type SlashCommandItem
} from '@/lib/composer/slash-commands'
import { AttachmentStrip } from './composer/AttachmentStrip'
import { MentionPopover } from './composer/MentionPopover'
import { SlashCommandPopover } from './composer/SlashCommandPopover'
import { QueuedMessagesTray } from './composer/QueuedMessagesTray'
import { attachmentsFromDataTransfer } from './composer/drop-utils'

const EMPTY_ATTACHMENTS: never[] = []
const EMPTY_QUEUE: never[] = []

type ChatComposerProps = {
  sessionId: string
  harness: HarnessStatus | undefined
  model?: string
  permissionMode: PermissionMode
  isRunning: boolean
  onSend: (text: string, attachmentPaths: string[]) => void
  onStop: () => void
  onTogglePermissionMode: (mode: PermissionMode) => void
  onChangeModel: (model?: string) => void
}

export function ChatComposer({
  sessionId,
  harness,
  model,
  permissionMode,
  isRunning,
  onSend,
  onStop,
  onTogglePermissionMode,
  onChangeModel
}: ChatComposerProps): React.JSX.Element {
  const harnesses = useAppStore((s) => s.harnesses)
  const skills = useAppStore((s) => s.skills)
  const toggleChangesPanel = useAppStore((s) => s.toggleChangesPanel)
  const draftState = useAppStore((s) => s.draftsBySession[sessionId])
  const queuedItems = useAppStore((s) => s.queueBySession[sessionId]) ?? EMPTY_QUEUE
  const setDraftText = useAppStore((s) => s.setDraftText)
  const addDraftAttachments = useAppStore((s) => s.addDraftAttachments)
  const removeDraftAttachment = useAppStore((s) => s.removeDraftAttachment)
  const clearDraft = useAppStore((s) => s.clearDraft)
  const enqueueMessage = useAppStore((s) => s.enqueueMessage)
  const removeQueuedMessage = useAppStore((s) => s.removeQueuedMessage)
  const editQueuedMessage = useAppStore((s) => s.editQueuedMessage)
  const sendQueuedMessageNow = useAppStore((s) => s.sendQueuedMessageNow)
  const composerDraftInjection = useAppStore((s) => s.composerDraftInjection)

  const draft = draftState?.text ?? ''
  const attachments = draftState?.attachments ?? EMPTY_ATTACHMENTS

  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const lastInjectedId = useRef<number>(0)

  const [workspaceFiles, setWorkspaceFiles] = useState<string[]>([])
  const [loadingFiles, setLoadingFiles] = useState(false)
  const [filesLoadedForSession, setFilesLoadedForSession] = useState<string | null>(null)
  const [activeMention, setActiveMention] = useState<ActiveMention | null>(null)
  const [mentionIndex, setMentionIndex] = useState(0)
  const [activeSlashQuery, setActiveSlashQuery] = useState<string | null>(null)
  const [slashIndex, setSlashIndex] = useState(0)

  const resizeTextarea = useCallback(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`
  }, [])

  // Resize textarea whenever session or draft changes (e.g. restoring a saved draft)
  useEffect(() => {
    resizeTextarea()
  }, [sessionId, draft, resizeTextarea])

  // Handle quote / file-comment draft injection
  useEffect(() => {
    if (!composerDraftInjection || composerDraftInjection.id === lastInjectedId.current) return
    lastInjectedId.current = composerDraftInjection.id
    const currentText = useAppStore.getState().draftsBySession[sessionId]?.text ?? ''
    const nextText = currentText
      ? `${currentText}\n${composerDraftInjection.text}`
      : composerDraftInjection.text
    setDraftText(sessionId, nextText)
    requestAnimationFrame(() => {
      const el = textareaRef.current
      if (!el) return
      resizeTextarea()
      el.focus()
      el.setSelectionRange(el.value.length, el.value.length)
    })
  }, [composerDraftInjection, resizeTextarea, sessionId, setDraftText])

  // Reset mention & slash state when switching sessions
  useEffect(() => {
    setActiveMention(null)
    setMentionIndex(0)
    setActiveSlashQuery(null)
    setSlashIndex(0)
  }, [sessionId])

  const ensureWorkspaceFiles = useCallback(() => {
    if (filesLoadedForSession === sessionId || loadingFiles) return
    setLoadingFiles(true)
    void window.api
      .listWorkspaceFiles(sessionId)
      .then((files) => {
        setWorkspaceFiles(files)
        setFilesLoadedForSession(sessionId)
      })
      .catch(() => {
        setWorkspaceFiles([])
      })
      .finally(() => {
        setLoadingFiles(false)
      })
  }, [filesLoadedForSession, loadingFiles, sessionId])

  const mentionMatches = useMemo(() => {
    if (!activeMention) return []
    return fuzzyMatchFiles(workspaceFiles, activeMention.query, 12)
  }, [activeMention, workspaceFiles])

  useEffect(() => {
    setMentionIndex(0)
  }, [activeMention?.query])

  const allSlashItems = useMemo(() => buildSlashCommandList(skills), [skills])
  const slashMatches = useMemo(
    () => (activeSlashQuery !== null ? filterSlashCommands(allSlashItems, activeSlashQuery) : []),
    [activeSlashQuery, allSlashItems]
  )

  useEffect(() => {
    setSlashIndex(0)
  }, [activeSlashQuery])

  const mentionedFiles = useMemo(() => extractFileMentions(draft), [draft])

  const availableModels = useMemo(
    () => (harness ? getHarnessModels(harnesses, harness.id) : []),
    [harness, harnesses]
  )

  const hasContent = draft.trim().length > 0 || attachments.length > 0
  const canSubmit = hasContent && Boolean(harness?.installed)

  const submit = (): void => {
    if (!canSubmit) return
    const textToSend = draft
    const attachmentsToSend = [...attachments]
    clearDraft(sessionId)
    setActiveMention(null)
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
    }

    if (isRunning) {
      enqueueMessage(sessionId, textToSend, attachmentsToSend)
      return
    }

    const prompt = buildPromptWithAttachments(textToSend, attachmentsToSend)
    if (prompt) {
      onSend(prompt, attachmentsToSend.map(a => a.absPath))
    }
  }

  const selectMention = (filePath: string): void => {
    if (!activeMention) return
    const { text, cursor } = insertMention(draft, activeMention, filePath)
    setDraftText(sessionId, text)
    setActiveMention(null)
    requestAnimationFrame(() => {
      const el = textareaRef.current
      if (!el) return
      resizeTextarea()
      el.focus()
      el.setSelectionRange(cursor, cursor)
    })
  }

  const selectSlashItem = (item: SlashCommandItem): void => {
    setActiveSlashQuery(null)
    if (item.kind === 'command') {
      clearDraft(sessionId)
      if (item.name === 'diff') toggleChangesPanel()
      else if (item.name === 'auto') onTogglePermissionMode('auto')
      else if (item.name === 'ask') onTogglePermissionMode('ask')
      return
    }
    const skillText = `Use the \`${item.name}\` skill${item.skill?.filePath ? ` (${item.skill.filePath})` : ''}: `
    setDraftText(sessionId, skillText)
    requestAnimationFrame(() => {
      const el = textareaRef.current
      if (!el) return
      resizeTextarea()
      el.focus()
      el.setSelectionRange(skillText.length, skillText.length)
    })
  }

  const updateMentionFromCursor = (value: string, cursor: number): void => {
    const slash = findActiveSlashCommand(value, cursor)
    setActiveSlashQuery(slash)
    if (slash !== null) {
      setActiveMention(null)
      return
    }
    const found = findActiveMention(value, cursor)
    setActiveMention(found)
    if (found) {
      ensureWorkspaceFiles()
    }
  }

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>): void => {
    const value = e.target.value
    setDraftText(sessionId, value)
    resizeTextarea()
    updateMentionFromCursor(value, e.target.selectionStart ?? value.length)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    if (activeSlashQuery !== null) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        if (slashMatches.length > 0) {
          setSlashIndex((i) => (i + 1) % slashMatches.length)
        }
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        if (slashMatches.length > 0) {
          setSlashIndex((i) => (i - 1 + slashMatches.length) % slashMatches.length)
        }
        return
      }
      if ((e.key === 'Enter' || e.key === 'Tab') && slashMatches.length > 0) {
        e.preventDefault()
        selectSlashItem(slashMatches[slashIndex] ?? slashMatches[0])
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        setActiveSlashQuery(null)
        return
      }
    }

    if (activeMention) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        if (mentionMatches.length > 0) {
          setMentionIndex((i) => (i + 1) % mentionMatches.length)
        }
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        if (mentionMatches.length > 0) {
          setMentionIndex((i) => (i - 1 + mentionMatches.length) % mentionMatches.length)
        }
        return
      }
      if ((e.key === 'Enter' || e.key === 'Tab') && mentionMatches.length > 0) {
        e.preventDefault()
        selectMention(mentionMatches[mentionIndex] ?? mentionMatches[0])
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        setActiveMention(null)
        return
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      submit()
    }
  }

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>): void => {
    const dt = e.clipboardData
    if (!dt || dt.files.length === 0) return
    // Intercept image / file pastes so screenshots attach cleanly
    e.preventDefault()
    void attachmentsFromDataTransfer(sessionId, dt).then((items) => {
      if (items.length > 0) addDraftAttachments(sessionId, items)
    })
  }

  const handlePickAttachments = (): void => {
    void window.api
      .pickComposerAttachments(sessionId)
      .then((items) => {
        if (items.length > 0) addDraftAttachments(sessionId, items)
      })
      .catch(() => undefined)
  }

  return (
    <div className="px-6 pb-4 pt-2">
      <div className="relative mx-auto max-w-[var(--chat-content-max-width)]">
        {harness && !harness.installed && (
          <div className="mb-2 flex items-center gap-2 rounded-lg border border-agent-question/35 bg-agent-question/10 px-3 py-2 text-xs text-agent-question">
            <AlertTriangle className="size-3.5 shrink-0" />
            <span>
              CLI <code className="font-mono">{harness.binaryName}</code> ({harness.label}) was not found on PATH. Install and authenticate it locally, then click refresh in the sidebar.
            </span>
          </div>
        )}

        <QueuedMessagesTray
          items={queuedItems}
          onEdit={(id) => {
            editQueuedMessage(sessionId, id)
            requestAnimationFrame(() => textareaRef.current?.focus())
          }}
          onSendNow={(id) => void sendQueuedMessageNow(sessionId, id)}
          onRemove={(id) => removeQueuedMessage(sessionId, id)}
        />

        {activeSlashQuery !== null && (
          <SlashCommandPopover
            items={slashMatches}
            activeIndex={slashIndex}
            onSelect={selectSlashItem}
            onHover={setSlashIndex}
          />
        )}

        {activeMention && (
          <MentionPopover
            files={mentionMatches}
            loading={loadingFiles}
            activeIndex={mentionIndex}
            onSelect={selectMention}
            onHover={setMentionIndex}
          />
        )}

        <div className="rounded-xl border border-chat-composer-border bg-chat-composer-surface shadow-xs transition-colors focus-within:border-ring">
          <AttachmentStrip
            sessionId={sessionId}
            attachments={attachments}
            onRemove={(id) => removeDraftAttachment(sessionId, id)}
          />

          {mentionedFiles.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 px-3 pt-2">
              {mentionedFiles.map((filePath) => (
                <button
                  key={filePath}
                  type="button"
                  onClick={() => void window.api.openFileLink(sessionId, filePath).catch(() => undefined)}
                  title={`Referenced file: ${filePath} (click to open)`}
                  className="inline-flex max-w-[240px] items-center gap-1 rounded-md bg-primary-soft px-1.5 py-0.5 font-mono text-3xs text-primary transition-colors hover:opacity-85"
                >
                  <FileCode2 className="size-2.5 shrink-0" />
                  <span className="truncate">{filePath}</span>
                </button>
              ))}
            </div>
          )}

          <textarea
            ref={textareaRef}
            rows={1}
            value={draft}
            onChange={handleInput}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            onClick={(e) =>
              updateMentionFromCursor(
                e.currentTarget.value,
                e.currentTarget.selectionStart ?? e.currentTarget.value.length
              )
            }
            disabled={!harness?.installed}
            placeholder={
              !harness?.installed
                ? `CLI ${harness?.binaryName ?? ''} unavailable`
                : isRunning
                  ? 'Type a follow-up to queue while the agent is running… (@ to mention files, ⌘V to paste images)'
                  : `Ask ${harness.label}… (@ to mention files, ⌘V to paste images, Shift+Enter for new line)`
            }
            className="scrollbar-sleek block max-h-44 w-full resize-none bg-transparent px-3.5 pt-3 pb-2 text-sm text-chat-foreground-strong placeholder:text-chat-foreground-faint focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 pb-2">
            <div className="flex items-center gap-1">
              {/* Attach files/images button */}
              <button
                type="button"
                onClick={handlePickAttachments}
                disabled={!harness?.installed}
                title="Attach files or images"
                className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
              >
                <Paperclip className="size-3.5" />
              </button>

              {/* Permission mode pill */}
              <button
                type="button"
                onClick={() =>
                  onTogglePermissionMode(permissionMode === 'ask' ? 'auto' : 'ask')
                }
                title={
                  permissionMode === 'ask'
                    ? 'Ask mode: prompts for approval before running tools'
                    : 'Auto-approve mode: automatically approves tools in this session'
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
                    <span>Approve tools</span>
                  </>
                ) : (
                  <>
                    <ShieldOff className="size-3" />
                    <span>Auto-approve</span>
                  </>
                )}
              </button>

              {/* Inline per-session Model selector */}
              {harness && availableModels.length > 0 && (
                <div className="relative inline-flex items-center">
                  <Cpu className="pointer-events-none absolute left-2 size-3 text-muted-foreground" />
                  <select
                    aria-label="Session model"
                    value={model ?? ''}
                    onChange={(e) => onChangeModel(e.target.value || undefined)}
                    title="Select model for this session"
                    className="h-7 max-w-[180px] cursor-pointer appearance-none rounded-md bg-transparent py-1 pr-6 pl-6 text-2xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus:outline-none"
                  >
                    <option value="">Default ({harness.label})</option>
                    {availableModels.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-1.5 size-3 text-muted-foreground" />
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {harness && (
                <span className="hidden font-mono text-3xs text-chat-foreground-faint sm:inline">
                  {harness.label}
                </span>
              )}

              {isRunning && (
                <>
                  <button
                    type="button"
                    onClick={submit}
                    disabled={!canSubmit}
                    title="Queue follow-up message (Enter)"
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-secondary px-2 text-2xs font-medium text-secondary-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <Clock className="size-3" />
                    <span>Queue</span>
                  </button>
                  <button
                    type="button"
                    onClick={onStop}
                    title="Stop current turn"
                    className="inline-flex size-7 items-center justify-center rounded-lg bg-destructive text-destructive-foreground transition-opacity hover:opacity-90"
                  >
                    <Square className="size-3 fill-current" />
                  </button>
                </>
              )}

              {!isRunning && (
                <button
                  type="button"
                  onClick={submit}
                  disabled={!canSubmit}
                  title="Send message (Enter)"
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
