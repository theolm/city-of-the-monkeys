import { ExecutionTime, WorkflowMetrics, UsageLabel } from './Metrics'
import { useState } from 'react'
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Circle,
  Clock,
  Download,
  FileDiff,
  GitBranch,
  GitMerge,
  GitPullRequest,
  Loader2,
  PanelLeft,
  Play,
  RotateCcw,
  Square,
  X,
  XCircle
} from 'lucide-react'
import type { HarnessId, WorkflowStageStatus } from '@shared/types'
import { getProjectAccentColor } from '@/lib/themes'
import { useAppStore } from '@/store/app-store'
import { MessageList } from '@/components/chat/MessageList'
import { ChatComposer } from '@/components/chat/ChatComposer'
import { ChatDropZone } from '@/components/chat/composer/ChatDropZone'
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
  const openWorkflowModal = useAppStore(s => s.openWorkflowModal)
  const openReviews = useAppStore(s => s.openReviews)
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
  const setSessionModel = useAppStore((s) => s.setSessionModel)
  const sendMessage = useAppStore((s) => s.sendMessage)
  const stopTurn = useAppStore((s) => s.stopTurn)
  const respondPermission = useAppStore((s) => s.respondPermission)
  const toggleChangesPanel = useAppStore((s) => s.toggleChangesPanel)
  const changesPanelOpen = useAppStore((s) => s.changesPanelOpen)
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed)
  const toggleSidebar = useAppStore((s) => s.toggleSidebar)
  const clearError = useAppStore((s) => s.clearError)

  const [actionBusy, setActionBusy] = useState<'merge' | 'pr' | 'export' | null>(null)
  const [actionNotice, setActionNotice] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const workflow = workflows.find((w) => w.id === activeWorkflowId)
  const queued = workflow?.dependencies?.length && !workflow.handoffs
  const blocked = queued && workflow.dependencies?.some(d => workflows.find(w=>w.id===d.workflowId)?.status !== 'completed')
  if (!workflow) return null

  const handleMergeWorktree = async (): Promise<void> => {
    setActionBusy('merge')
    setActionError(null)
    setActionNotice(null)
    try {
      const res = await window.api.mergeWorkflowWorktree(workflow.id)
      setActionNotice(`Merged into "${res.mergedInto}" (${res.sha})`)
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
      setActionNotice(res.url ? `PR created: ${res.url}` : 'Pull request created on GitHub')
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err))
    } finally {
      setActionBusy(null)
    }
  }

  const reviewCreatedPr = async (): Promise<void> => {
    if (!workflow.pullRequestUrl) return
    setActionBusy('pr')
    setActionError(null)
    try {
      const id = await window.api.startReview(workflow.projectId, workflow.pullRequestUrl)
      if (id) await useAppStore.getState().selectWorkflow(id)
    } catch (error) {
      setActionError(String(error))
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
        setActionNotice(`Report saved to ${res.savedPath}`)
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
    <ChatDropZone
      sessionId={viewedStage.sessionId}
      className="relative flex h-full flex-1 flex-col overflow-hidden bg-chat-canvas"
    >
      {/* Unified 48px Toolbar */}
      <header
        className={cn(
          'app-drag-region flex h-12 shrink-0 items-center justify-between border-b border-border px-5',
          sidebarCollapsed && 'pl-[124px]'
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          {sidebarCollapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              title="Show sidebar"
              className="app-no-drag inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <PanelLeft className="size-4" />
            </button>
          )}
          {project && (
            <>
              <span
                className="size-2 shrink-0 rounded-full"
                style={{ backgroundColor: getProjectAccentColor(project.id) }}
              />
              <span className="truncate text-xs text-muted-foreground">{project.name}</span>
              <span className="text-muted-foreground/40">/</span>
            </>
          )}
          <span className="truncate text-xs font-medium text-foreground">{workflow.title}</span>
        </div>

        <div className="app-no-drag flex shrink-0 items-center gap-1.5">
          {!workflow.review && (
            <button
              className="rounded-md border border-border px-2 py-1 text-2xs hover:bg-accent"
              onClick={() => openWorkflowModal(workflow.projectId, workflow.id)}
              title="Duplicate workflow"
            >
              Duplicate workflow
            </button>
          )}
          {workflow.review && (
            <button className="text-xs text-primary" onClick={() => openReviews(workflow.projectId)}>Review history</button>
          )}
          {workflow.pullRequestUrl && (
            <a className="text-xs text-primary" href={workflow.pullRequestUrl} target="_blank" rel="noreferrer">Open PR</a>
          )}
          {workflow.pullRequestUrl && (
            <button disabled={actionBusy !== null} className="text-xs text-primary" onClick={() => void reviewCreatedPr()}>Review PR</button>
          )}
          {workflow.worktreeBranch && (
            <>
              <button
                type="button"
                disabled={actionBusy !== null}
                onClick={() => void handleMergeWorktree()}
                title="Merge this branch into the repository's main branch"
                className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-2xs font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-40"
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
                title="Push and open a Pull Request via GitHub CLI (gh)"
                className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-2xs font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-40"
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
            title="Export workflow report as Markdown"
            className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-2xs font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-40"
          >
            <Download className="size-3" />
            <span>.md</span>
          </button>
          <button
            type="button"
            onClick={toggleChangesPanel}
            title="Toggle Git changes panel"
            className={cn(
              'inline-flex items-center gap-1 rounded-md border px-2 py-1 text-2xs font-medium transition-colors',
              changesPanelOpen
                ? 'border-primary/40 bg-primary-soft text-primary'
                : 'border-border bg-card text-foreground hover:bg-accent'
            )}
          >
            <FileDiff className="size-3" />
            <span>Diff</span>
          </button>
        </div>
      </header>

      {/* Editorial Workflow Header + Underline Stage Tabs (Yogurt-inspired) */}
      <div className="shrink-0 border-b border-border bg-background px-6 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-semibold tracking-tight text-foreground">
            {workflow.title}
          </h1>
          <div className="flex flex-wrap items-center gap-1.5">
            <WorkflowMetrics stages={workflow.stages} />
            {workflow.review ? (
              <span className="font-mono text-2xs text-muted-foreground" title={workflow.worktreePath}>
                {workflow.review.base.slice(0, 8)}…{workflow.review.head.slice(0, 8)}
                {workflow.reviewOutdated && ' · Outdated'}
              </span>
            ) : workflow.worktreeBranch ? (
              <span
                title={`Isolated worktree: ${workflow.worktreePath}`}
                className="inline-flex items-center gap-1 rounded-md border border-status-success/35 bg-status-success/10 px-2 py-0.5 font-mono text-3xs text-status-success"
              >
                <GitBranch className="size-2.5" />
                {workflow.worktreeBranch}
              </span>
            ) : (
              project?.isGitRepo &&
              project.gitBranch && (
                <span className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 font-mono text-3xs text-muted-foreground">
                  <GitBranch className="size-2.5" />
                  {project.gitBranch}
                </span>
              )
            )}
            <span className="rounded-md border border-border bg-card px-2 py-0.5 text-3xs font-medium text-muted-foreground">
              {workflow.status === 'completed'
                ? 'Completed'
                : workflow.status === 'running'
                  ? 'Running'
                  : workflow.status === 'waiting_approval'
                    ? 'Waiting approval'
                    : workflow.status === 'failed'
                      ? 'Failed'
                      : 'Draft'}
            </span>
          </div>
        </div>

        {/* Underline Stage Tabs */}
        <div className="mt-3 flex items-center gap-5 overflow-x-auto">
          {workflow.stages.map((st, idx) => {
            const isSelected = idx === stageIndex
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => void selectWorkflowStage(idx)}
                className={cn(
                  'relative inline-flex shrink-0 items-center gap-1.5 pb-2.5 text-xs transition-colors',
                  isSelected
                    ? 'font-semibold text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <StageStatusIcon status={st.status} />
                <span>
                  {idx + 1}. {st.name}
                </span>
                <span className="rounded bg-card px-1.5 py-0.25 font-mono text-3xs text-muted-foreground">
                  {HARNESS_SHORT[st.harnessId]}
                </span>
                <ExecutionTime stages={[st]} />
                {isSelected && (
                  <span className="absolute right-0 bottom-0 left-0 h-0.5 rounded-full bg-primary" />
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* Stage Gate / Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-4 py-2 text-xs">
        <div className="min-w-0 flex-1 text-muted-foreground">
          {viewedStage.usage && <div><UsageLabel usage={viewedStage.usage} /></div>}
          {viewedStage.status === 'waiting_approval' ? (
            <span className="text-foreground">
              Stage <strong>{viewedStage.name}</strong> is complete. Send follow-up instructions below or approve to start{' '}
              <strong>{nextStage?.name}</strong> ({nextStage ? HARNESS_SHORT[nextStage.harnessId] : ''}).
            </span>
          ) : viewedStage.status === 'running' ? (
            <span>
              Running <strong>{viewedStage.name}</strong> with{' '}
              <strong>{harness?.label ?? viewedStage.harnessId}</strong>...
            </span>
          ) : viewedStage.status === 'failed' ? (
            <span className="text-destructive">
              Failed stage {viewedStage.name}: {viewedStage.error ?? 'unknown error'}
            </span>
          ) : viewedStage.status === 'completed' ? (
            <span>
              Stage <strong>{viewedStage.name}</strong> is complete. Run it again or continue chatting below.
            </span>
          ) : (
            <span>
              Stage <strong>{viewedStage.name}</strong> is pending.
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {viewedStage.diffSummary && viewedStage.diffSummary.filesChanged > 0 && (
            <button
              type="button"
              onClick={toggleChangesPanel}
              title="Open diff panel"
              className="inline-flex items-center gap-1 rounded-md border border-border bg-background/70 px-2 py-1 font-mono text-3xs text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <span>{viewedStage.diffSummary.filesChanged} files</span>
              {viewedStage.diffSummary.additions > 0 && (
                <span className="text-status-success">+{viewedStage.diffSummary.additions}</span>
              )}
              {viewedStage.diffSummary.deletions > 0 && (
                <span className="text-destructive">-{viewedStage.diffSummary.deletions}</span>
              )}
            </button>
          )}
          {viewedStage.status === 'running' || (queued && workflow.status === 'draft') ? (
            <button
              type="button"
              onClick={() => void stopWorkflow(workflow.id)}
              className="inline-flex items-center gap-1 rounded-md bg-destructive px-2.5 py-1 text-xs font-medium text-destructive-foreground hover:opacity-90"
            >
              <Square className="size-3 fill-current" />
              Stop
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={Boolean(blocked || (queued && stageIndex !== 0))}
                onClick={() => void runWorkflowStage(workflow.id, stageIndex)}
                className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-accent"
              >
                {viewedStage.status === 'pending' ? (
                  <>
                    <Play className="size-3 fill-current" />
                    Run stage
                  </>
                ) : (
                  <>
                    <RotateCcw className="size-3" />
                    Run again
                  </>
                )}
              </button>

              {viewedStage.status === 'waiting_approval' && !isLastStage && (
                <button
                  type="button"
                  onClick={() => void approveAndAdvanceWorkflow(workflow.id)}
                  className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground hover:opacity-90"
                >
                  <span>Approve and continue</span>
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
        sessionId={viewedStage.sessionId}
        messages={messages}
        pendingPermissions={pendingPermissions}
        isRunning={Boolean(stageSession?.isRunning || viewedStage.status === 'running')}
        onRespondPermission={(reqId, optId) => void respondPermission(reqId, optId)}
        onRetry={(prompt, paths) => void sendMessage(viewedStage.sessionId, prompt, paths)}
      />

      {/* Follow-up / intervention composer for this stage */}
      {queued ? <div className="border-t border-border p-4 text-xs text-muted-foreground">
        {workflow.status === 'failed' ? 'Paused' : 'Waiting for completion'} · {workflow.dependencies?.map(d=>d.title+' ('+(workflows.find(w=>w.id===d.workflowId)?.status ?? 'unavailable')+')').join(', ')}
      </div> : <ChatComposer
        sessionId={viewedStage.sessionId}
        harness={harness}
        model={stageSession?.model}
        permissionMode={stageSession?.permissionMode ?? viewedStage.permissionMode}
        isRunning={Boolean(stageSession?.isRunning || viewedStage.status === 'running')}
        onSend={(text, paths) => void sendMessage(viewedStage.sessionId, text, paths)}
        onStop={() => void stopTurn(viewedStage.sessionId)}
        onTogglePermissionMode={(mode) => void setPermissionMode(viewedStage.sessionId, mode)}
        onChangeModel={(nextModel) => void setSessionModel(viewedStage.sessionId, nextModel)}
      />}
    </ChatDropZone>
  )
}
