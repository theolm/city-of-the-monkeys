import { useCallback, useEffect, useState } from 'react'
import {
  Check,
  FileCode2,
  GitCommitHorizontal,
  Loader2,
  MessageSquarePlus,
  RefreshCw,
  RotateCcw,
  X
} from 'lucide-react'
import type { GitFileChange, GitRepoChanges } from '@shared/types'
import { useAppStore } from '@/store/app-store'
import { cn } from '@/lib/cn'

const STATUS_BADGE: Record<GitFileChange['status'], { letter: string; className: string }> = {
  modified: { letter: 'M', className: 'text-amber-500 border-amber-500/30 bg-amber-500/10' },
  added: { letter: 'A', className: 'text-status-success border-status-success/30 bg-status-success/10' },
  untracked: { letter: 'U', className: 'text-status-success border-status-success/30 bg-status-success/10' },
  deleted: { letter: 'D', className: 'text-destructive border-destructive/30 bg-destructive/10' },
  renamed: { letter: 'R', className: 'text-blue-400 border-blue-400/30 bg-blue-400/10' }
}

type ChangesPanelProps = {
  projectId: string
  workflowId?: string
  refreshToken: number
}

export function ChangesPanel({
  projectId,
  workflowId,
  refreshToken
}: ChangesPanelProps): React.JSX.Element {
  const toggleChangesPanel = useAppStore((s) => s.toggleChangesPanel)
  const injectComposerDraft = useAppStore((s) => s.injectComposerDraft)
  const refreshProjectGit = useAppStore((s) => s.refreshProjectGit)
  const changesFocusFile = useAppStore((s) => s.changesFocusFile)
  const clearChangesFocusFile = useAppStore((s) => s.clearChangesFocusFile)

  const [changes, setChanges] = useState<GitRepoChanges | null>(null)
  const [loading, setLoading] = useState(false)
  const [selectedFile, setSelectedFile] = useState<GitFileChange | null>(null)
  const [fileDiff, setFileDiff] = useState<string>('')
  const [loadingDiff, setLoadingDiff] = useState(false)
  const reviewing = useAppStore(s => Boolean(s.workflows.find(w => w.id === workflowId)?.review))
  const [commitMessage, setCommitMessage] = useState('')
  const [committing, setCommitting] = useState(false)
  const [commitNotice, setCommitNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loadChanges = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const next = await window.api.getGitChanges(projectId, workflowId)
      setChanges(next)
      const requested = useAppStore.getState().changesFocusFile
      if (requested) {
        const matched = next.files.find((f) => f.path === requested)
        if (matched) {
          setSelectedFile(matched)
        }
        clearChangesFocusFile()
      } else {
        setSelectedFile((prev) => {
          if (!prev) return next.files[0] ?? null
          return next.files.find((f) => f.path === prev.path) ?? next.files[0] ?? null
        })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }, [projectId, workflowId, clearChangesFocusFile])

  useEffect(() => {
    if (!changesFocusFile || !changes) return
    const matched = changes.files.find((f) => f.path === changesFocusFile)
    if (matched) {
      setSelectedFile(matched)
      clearChangesFocusFile()
    }
  }, [changesFocusFile, changes, clearChangesFocusFile])

  useEffect(() => {
    void loadChanges()
  }, [loadChanges, refreshToken])

  useEffect(() => {
    if (!selectedFile) {
      setFileDiff('')
      return
    }
    let cancelled = false
    setLoadingDiff(true)
    void window.api
      .getGitFileDiff(projectId, selectedFile.path, selectedFile.status === 'untracked', workflowId)
      .then((diff) => {
        if (!cancelled) setFileDiff(diff)
      })
      .catch(() => {
        if (!cancelled) setFileDiff('')
      })
      .finally(() => {
        if (!cancelled) setLoadingDiff(false)
      })
    return () => {
      cancelled = true
    }
  }, [projectId, workflowId, selectedFile, refreshToken])

  const handleRevert = async (file: GitFileChange): Promise<void> => {
    try {
      await window.api.revertGitFile(projectId, file.path, file.status === 'untracked', workflowId)
      await loadChanges()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleCommit = async (): Promise<void> => {
    if (!commitMessage.trim() || committing) return
    setCommitting(true)
    setError(null)
    try {
      const { sha } = await window.api.commitAllGit(projectId, commitMessage.trim(), workflowId)
      setCommitMessage('')
      setCommitNotice(`Commit ${sha} criado`)
      setTimeout(() => setCommitNotice(null), 3000)
      await Promise.all([loadChanges(), refreshProjectGit(projectId)])
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setCommitting(false)
    }
  }

  const handleCommentOnFile = (file: GitFileChange): void => {
    injectComposerDraft(`Sobre o arquivo \`${file.path}\`: `)
  }

  return (
    <aside className="flex h-full w-[420px] shrink-0 flex-col overflow-hidden border-l border-border bg-float shadow-float">
      {/* Header */}
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-border px-4">
        <div className="flex items-center gap-2">
          <FileCode2 className="size-3.5 text-muted-foreground" />
          <span className="text-xs font-semibold text-foreground">Mudanças Git</span>
          {changes?.isGitRepo && (
            <span className="rounded-full border border-border bg-muted px-1.5 py-0.25 font-mono text-3xs text-muted-foreground">
              {changes.files.length}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void loadChanges()}
            title="Atualizar alterações"
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
          </button>
          <button
            type="button"
            onClick={toggleChangesPanel}
            title="Fechar painel"
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="size-3.5" />
          </button>
        </div>
      </div>

      {error && (
        <div className="border-b border-destructive/30 bg-destructive/10 px-3 py-1.5 text-2xs text-destructive">
          {error}
        </div>
      )}

      {!changes?.isGitRepo ? (
        <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-muted-foreground">
          Esta pasta não é um repositório Git.
        </div>
      ) : changes.files.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <Check className="mb-2 size-5 text-status-success" />
          <p className="text-xs font-medium text-foreground">Working tree limpo</p>
          <p className="mt-1 text-2xs text-muted-foreground">
            Nenhuma alteração pendente neste repositório.
          </p>
        </div>
      ) : (
        <>
          {/* File list */}
          <div className="scrollbar-sleek max-h-48 shrink-0 overflow-y-auto border-b border-border p-1.5">
            {changes.files.map((file) => {
              const badge = STATUS_BADGE[file.status]
              const isSelected = selectedFile?.path === file.path
              return (
                <div
                  key={file.path}
                  onClick={() => setSelectedFile(file)}
                  className={cn(
                    'group flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-xs transition-colors',
                    isSelected
                      ? 'bg-accent font-medium text-foreground'
                      : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                  )}
                >
                  <span
                    className={cn(
                      'inline-flex size-4 shrink-0 items-center justify-center rounded border font-mono text-3xs font-semibold',
                      badge.className
                    )}
                  >
                    {badge.letter}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-mono text-2xs">
                    {file.path}
                  </span>
                  <span className="shrink-0 font-mono text-3xs">
                    {file.additions > 0 && (
                      <span className="text-status-success">+{file.additions}</span>
                    )}
                    {file.deletions > 0 && (
                      <span className="ml-1 text-destructive">-{file.deletions}</span>
                    )}
                  </span>
                </div>
              )
            })}
          </div>

          {/* Selected file diff viewer */}
          <div className="flex min-h-0 flex-1 flex-col">
            {selectedFile && (
              <>
                <div className="flex shrink-0 items-center justify-between border-b border-border bg-muted/30 px-3 py-1.5">
                  <span className="min-w-0 truncate font-mono text-2xs text-foreground">
                    {selectedFile.path}
                  </span>
                  <div className="ml-2 flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleCommentOnFile(selectedFile)}
                      title="Referenciar arquivo no chat"
                      className="inline-flex items-center gap-1 rounded border border-border bg-background px-1.5 py-0.5 text-3xs text-foreground hover:bg-accent"
                    >
                      <MessageSquarePlus className="size-3" />
                      <span>Comentar</span>
                    </button>
                    {!reviewing && <button
                      type="button"
                      onClick={() => void handleRevert(selectedFile)}
                      title="Descartar alterações deste arquivo"
                      className="inline-flex items-center gap-1 rounded border border-border bg-background px-1.5 py-0.5 text-3xs text-muted-foreground hover:border-destructive/40 hover:text-destructive"
                    >
                      <RotateCcw className="size-3" />
                      <span>Reverter</span>
                    </button>}
                  </div>
                </div>

                <div className="scrollbar-sleek flex-1 overflow-auto bg-chat-code-surface p-2 font-mono text-chat-code">
                  {loadingDiff ? (
                    <div className="flex items-center gap-2 p-2 font-sans text-xs text-muted-foreground">
                      <Loader2 className="size-3.5 animate-spin" />
                      <span>Carregando diff...</span>
                    </div>
                  ) : !fileDiff ? (
                    <div className="p-2 font-sans text-xs text-muted-foreground">
                      Sem diff textual disponível.
                    </div>
                  ) : (
                    <div className="space-y-0">
                      {fileDiff.split('\n').map((line, idx) => {
                        const isAdd = line.startsWith('+') && !line.startsWith('+++')
                        const isDel = line.startsWith('-') && !line.startsWith('---')
                        const isHunk = line.startsWith('@@')
                        const isMeta =
                          line.startsWith('diff --git') ||
                          line.startsWith('index ') ||
                          line.startsWith('--- ') ||
                          line.startsWith('+++ ')
                        return (
                          <div
                            key={idx}
                            className={cn(
                              'whitespace-pre px-1.5 leading-[18px]',
                              isAdd && 'bg-status-success/12 text-status-success',
                              isDel && 'bg-destructive/12 text-destructive',
                              isHunk && 'mt-1 bg-muted/50 text-muted-foreground',
                              isMeta && 'text-muted-foreground/70'
                            )}
                          >
                            {line || ' '}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Quick commit footer */}
          {!reviewing && <div className="shrink-0 border-t border-border p-2.5">
            {commitNotice && (
              <div className="mb-1.5 text-2xs font-medium text-status-success">
                {commitNotice}
              </div>
            )}
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={commitMessage}
                onChange={(e) => setCommitMessage(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    void handleCommit()
                  }
                }}
                placeholder="Mensagem de commit rápido..."
                className="min-w-0 flex-1 rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
              />
              <button
                type="button"
                disabled={!commitMessage.trim() || committing}
                onClick={() => void handleCommit()}
                className="inline-flex shrink-0 items-center gap-1 rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                {committing ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : (
                  <GitCommitHorizontal className="size-3.5" />
                )}
                <span>Commit</span>
              </button>
            </div>
          </div>}
        </>
      )}
    </aside>
  )
}
