import { useState } from 'react'
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Circle,
  Clock,
  Download,
  FileDiff,
  FolderGit2,
  GitBranch,
  GitMerge,
  GitPullRequest,
  Layers,
  Loader2,
  Play,
  RotateCcw,
  Square,
  X,
  XCircle
} from 'lucide-react'
import type { HarnessId, WorkflowStageStatus } from '@shared/types'
import { useAppStore } from '@/store/app-store'
import { MessageList } from '@/components/chat/MessageList'
import { ChatComposer } from '@/components/chat/ChatComposer'
import { cn } from '@/lib/cn'

const HARNESS_SHORT: Record<HarnessId, string> = {
  antigravity: 'Agy',
  claude: 'Claude',
  codex: 'Codex'
}

function StageStatusIcon({ status }: { status: WorkflowStageStatus }): React.JSX.Element {
  switch (status) {
    case 'running':
      return <Loader2 className="size-3.5 shrink-0 animate-spin text-agent-working" />
    case 'completed':
      return <CheckCircle2 className="size-3.5 shrink-0 text-status-success" />
    case 'waiting_approval':
      return <Clock className="size-3.5 shrink-0 text-agent-question" />
    case 'failed':
      return <XCircle className="size-3.5 shrink-0 text-destructive" />
    default:
      return <Circle className="size-3.5 shrink-0 text-muted-foreground/50" />
  }
}

export function WorkflowView(): React.JSX.Element | null {
  const workflows = useAppStore((s) => s.workflows)
  const projects = useAppStore((s) => s.projects)
  const sessions = useAppStore((s) => s.sessions)
  const harnesses = useAppStore((s) => s.harnesses)
  const activeWorkflowId = useAppStore((s) => s.activeWorkflowId)
  const stageIndex = useAppStore((s) => s.activeWorkflowStageIndex)
  const messagesBySession = useAppStore((s) => s.messagesBySession)
  const pendingPermissionsBySession = useAppStore((s) => s.pendingPermissionsBySession)
  const errorBanner = useAppStore((s) => s.errorBanner)

  const selectWorkflowStage = useAppStore((s) => s.selectWorkflowStage)
  const runWorkflowStage = useAppStore((s) => s.runWorkflowStage)
  const approveAndAdvanceWorkflow = useAppStore((s) => s.approveAndAdvanceWorkflow)
  const stopWorkflow = useAppStore((s) => s.stopWorkflow)
  const setPermissionMode = useAppStore((s) => s.setPermissionMode)
  const sendMessage = useAppStore((s) => s.sendMessage)
  const stopTurn = useAppStore((s) => s.stopTurn)
  const respondPermission = useAppStore((s) => s.respondPermission)
  const toggleChangesPanel = useAppStore((s) => s.toggleChangesPanel)
  const changesPanelOpen = useAppStore((s) => s.changesPanelOpen)
  const clearError = useAppStore((s) => s.clearError)

  const [actionBusy, setActionBusy] = useState<'merge' | 'pr' | 'export' | null>(null)
  const [actionNotice, setActionNotice] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const workflow = workflows.find((w) => w.id === activeWorkflowId)
  if (!workflow) return null

  const handleMergeWorktree = async (): Promise<void> => {
    setActionBusy('merge')
    setActionError(null)
    setActionNotice(null)
    try {
      const res = await window.api.mergeWorkflowWorktree(workflow.id)
      setActionNotice(`Merge concluído em "${res.mergedInto}" (${res.sha})`)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err))
    } finally {
      setActionBusy(null)
    }
  }

  const handleCreatePr = async (): Promise<void> => {
    setActionBusy('pr')
    setActionError(null)
    setActionNotice(null)
    try {
      const res = await window.api.createWorkflowPullRequest(workflow.id)
      setActionNotice(res.url ? `PR criado: ${res.url}` : 'Pull Request criado no GitHub')
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err))
    } finally {
      setActionBusy(null)
    }
  }

  const handleExportMarkdown = async (): Promise<void> => {
    setActionBusy('export')
    setActionError(null)
    setActionNotice(null)
    try {
      const res = await window.api.exportWorkflowMarkdown(workflow.id)
      if (res.savedPath) {
        setActionNotice(`Relatório salvo em ${res.savedPath}`)
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err))
    } finally {
      setActionBusy(null)
    }
  }

  const project = projects.find((p) => p.id === workflow.projectId)
  const viewedStage = workflow.stages[stageIndex] ?? workflow.stages[0]
  if (!viewedStage) return null

  const stageSession = sessions.find((s) => s.id === viewedStage.sessionId)
  const harness = harnesses.find((h) => h.id === viewedStage.harnessId)
  const messages = messagesBySession[viewedStage.sessionId] ?? []
  const pendingPermissions = pendingPermissionsBySession[viewedStage.sessionId] ?? []
  const isLastStage = stageIndex === workflow.stages.length - 1
  const nextStage = workflow.stages[stageIndex + 1]

  return (
    <main className="flex h-full flex-1 flex-col overflow-hidden rounded-lg border border-border bg-chat-canvas">
      {/* Header */}
      <header className="app-drag-region flex h-10 shrink-0 items-center justify-between border-b border-border px-4">
        <div className="flex min-w-0 items-center gap-2">
          <Layers className="size-3.5 shrink-0 text-muted-foreground" />
          {project && (
            <>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-foreground">
                <FolderGit2 className="size-3 text-muted-foreground" />
                {project.name}
              </span>
              {workflow.worktreeBranch ? (
                <span
                  title={`Worktree isolado: ${workflow.worktreePath}`}
                  className="inline-flex items-center gap-1 rounded-full border border-status-success/40 bg-status-success/10 px-2 py-0.5 font-mono text-3xs text-status-success"
                >
                  <GitBranch className="size-2.5" />
                  {workflow.worktreeBranch}
                </span>
              ) : (
                project.isGitRepo &&
                project.gitBranch && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2 py-0.5 font-mono text-3xs text-muted-foreground">
                    <GitBranch className="size-2.5" />
                    {project.gitBranch}
                  </span>
                )
              )}
              <span className="text-muted-foreground/40">/</span>
            </>
          )}
          <span className="truncate text-xs font-medium text-foreground">{workflow.title}</span>
        </div>

        <div className="app-no-drag flex shrink-0 items-center gap-1.5">
          {workflow.worktreeBranch && (
            <>
              <button
                type="button"
                disabled={actionBusy !== null}
                onClick={() => void handleMergeWorktree()}
                title="Fazer merge desta branch na branch principal do repositório"
                className="inline-flex items-center gap-1 rounded-md border border-border bg-background/60 px-2 py-0.5 text-3xs font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-40"
              >
                {actionBusy === 'merge' ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : (
                  <GitMerge className="size-3" />
                )}
                <span>Merge</span>
              </button>
              <button
                type="button"
                disabled={actionBusy !== null}
                onClick={() => void handleCreatePr()}
                title="Fazer push e abrir Pull Request via GitHub CLI (gh)"
                className="inline-flex items-center gap-1 rounded-md border border-border bg-background/60 px-2 py-0.5 text-3xs font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-40"
              >
                {actionBusy === 'pr' ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : (
                  <GitPullRequest className="size-3" />
                )}
                <span>PR</span>
              </button>
            </>
          )}
          <button
            type="button"
            disabled={actionBusy !== null}
            onClick={() => void handleExportMarkdown()}
            title="Exportar relatório completo do workflow em Markdown"
            className="inline-flex items-center gap-1 rounded-md border border-border bg-background/60 px-2 py-0.5 text-3xs font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-40"
          >
            <Download className="size-3" />
            <span>.md</span>
          </button>
          <button
            type="button"
            onClick={toggleChangesPanel}
            title="Mostrar/ocultar painel de mudanças Git"
            className={cn(
              'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-3xs font-medium transition-colors',
              changesPanelOpen
                ? 'border-ring bg-accent text-foreground'
                : 'border-border bg-background/60 text-foreground hover:bg-accent'
            )}
          >
            <FileDiff className="size-3" />
            <span>Diff</span>
          </button>
          <span className="rounded-full border border-border bg-secondary px-2 py-0.5 text-3xs font-medium text-secondary-foreground">
            {workflow.status === 'completed'
              ? 'Concluído'
              : workflow.status === 'running'
                ? 'Executando'
                : workflow.status === 'waiting_approval'
                  ? 'Aguardando aprovação'
                  : workflow.status === 'failed'
                    ? 'Erro'
                    : 'Rascunho'}
          </span>
        </div>
      </header>

      {/* Stage Stepper */}
      <div className="flex items-center gap-1.5 overflow-x-auto border-b border-border bg-card/50 px-4 py-2">
        {workflow.stages.map((st, idx) => {
          const isSelected = idx === stageIndex
          return (
            <div key={st.id} className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => void selectWorkflowStage(idx)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors',
                  isSelected
                    ? 'border-ring bg-accent font-medium text-foreground'
                    : 'border-border bg-background/40 text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                )}
              >
                <StageStatusIcon status={st.status} />
                <span>
                  {idx + 1}. {st.name}
                </span>
                <span className="rounded border border-border bg-background/60 px-1 font-mono text-3xs text-muted-foreground">
                  {HARNESS_SHORT[st.harnessId]}
                </span>
              </button>
              {idx < workflow.stages.length - 1 && (
                <ArrowRight className="size-3 shrink-0 text-muted-foreground/40" />
              )}
            </div>
          )
        })}
      </div>

      {/* Stage Gate / Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-4 py-2 text-xs">
        <div className="min-w-0 flex-1 text-muted-foreground">
          {viewedStage.status === 'waiting_approval' ? (
            <span className="text-foreground">
              Etapa <strong>{viewedStage.name}</strong> concluída. Revise abaixo (você pode enviar mensagens de ajuste) ou aprove para iniciar{' '}
              <strong>{nextStage?.name}</strong> ({nextStage ? HARNESS_SHORT[nextStage.harnessId] : ''}).
            </span>
          ) : viewedStage.status === 'running' ? (
            <span>
              Executando <strong>{viewedStage.name}</strong> com{' '}
              <strong>{harness?.label ?? viewedStage.harnessId}</strong>...
            </span>
          ) : viewedStage.status === 'failed' ? (
            <span className="text-destructive">
              Falha na etapa {viewedStage.name}: {viewedStage.error ?? 'erro desconhecido'}
            </span>
          ) : viewedStage.status === 'completed' ? (
            <span>
              Etapa <strong>{viewedStage.name}</strong> concluída. Você pode reexecutar ou continuar conversando abaixo.
            </span>
          ) : (
            <span>
              Etapa <strong>{viewedStage.name}</strong> aguardando execução.
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {viewedStage.diffSummary && viewedStage.diffSummary.filesChanged > 0 && (
            <button
              type="button"
              onClick={toggleChangesPanel}
              title="Abrir painel de diff"
              className="inline-flex items-center gap-1 rounded-md border border-border bg-background/70 px-2 py-1 font-mono text-3xs text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <span>{viewedStage.diffSummary.filesChanged} arq.</span>
              {viewedStage.diffSummary.additions > 0 && (
                <span className="text-status-success">+{viewedStage.diffSummary.additions}</span>
              )}
              {viewedStage.diffSummary.deletions > 0 && (
                <span className="text-destructive">-{viewedStage.diffSummary.deletions}</span>
              )}
            </button>
          )}
          {viewedStage.status === 'running' ? (
            <button
              type="button"
              onClick={() => void stopWorkflow(workflow.id)}
              className="inline-flex items-center gap-1 rounded-md bg-destructive px-2.5 py-1 text-xs font-medium text-destructive-foreground hover:opacity-90"
            >
              <Square className="size-3 fill-current" />
              Parar
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void runWorkflowStage(workflow.id, stageIndex)}
                className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-accent"
              >
                {viewedStage.status === 'pending' ? (
                  <>
                    <Play className="size-3 fill-current" />
                    Executar etapa
                  </>
                ) : (
                  <>
                    <RotateCcw className="size-3" />
                    Reexecutar
                  </>
                )}
              </button>

              {viewedStage.status === 'waiting_approval' && !isLastStage && (
                <button
                  type="button"
                  onClick={() => void approveAndAdvanceWorkflow(workflow.id)}
                  className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground hover:opacity-90"
                >
                  <span>Aprovar e avançar</span>
                  <ArrowRight className="size-3" />
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Optional top notice / error banners */}
      {actionNotice && (
        <div className="flex items-center justify-between border-b border-status-success/30 bg-status-success/10 px-4 py-2 text-xs text-status-success">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-3.5 shrink-0" />
            <span className="truncate">{actionNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="rounded p-0.5 hover:bg-status-success/20"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {(errorBanner || actionError) && (
        <div className="flex items-center justify-between border-b border-destructive/30 bg-destructive/10 px-4 py-2 text-xs text-destructive">
          <div className="flex items-center gap-2">
            <AlertCircle className="size-3.5 shrink-0" />
            <span>{actionError ?? errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              clearError()
              setActionError(null)
            }}
            className="rounded p-0.5 hover:bg-destructive/20"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {/* Stage transcript */}
      <MessageList
        messages={messages}
        pendingPermissions={pendingPermissions}
        onRespondPermission={(reqId, optId) => void respondPermission(reqId, optId)}
      />

      {/* Follow-up / intervention composer for this stage */}
      <ChatComposer
        harness={harness}
        permissionMode={stageSession?.permissionMode ?? viewedStage.permissionMode}
        isRunning={Boolean(stageSession?.isRunning || viewedStage.status === 'running')}
        onSend={(text) => void sendMessage(viewedStage.sessionId, text)}
        onStop={() => void stopTurn(viewedStage.sessionId)}
        onTogglePermissionMode={(mode) => void setPermissionMode(viewedStage.sessionId, mode)}
      />
    </main>
  )
}
