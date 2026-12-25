import { WorkflowMetrics } from '../workflow/Metrics'
import { useState } from 'react'
import {
  ArrowUpRight,
  GitBranch,
  Loader2,
  Play,
  CircleAlert,
  CircleCheck,
  Clock,
  PauseCircle
} from 'lucide-react'
import { useAppStore } from '@/store/app-store'
import type { KingCommand, KingItem } from '@shared/king'
import { field, primary, secondary } from './KingSettingsPanel'

export function RunRow({ id }: { id: string }) {
  const w = useAppStore((s) => s.workflows.find((w) => w.id === id))
  const project = useAppStore((s) => s.projects.find((p) => p.id === w?.projectId))
  const open = useAppStore((s) => s.selectWorkflow)
  const workflows = useAppStore((s) => s.workflows)
  const pending =
    w?.dependencies?.filter(
      (d) => workflows.find((source) => source.id === d.workflowId)?.status !== 'completed'
    ) ?? []
  const blocked = pending.some((d) =>
    ['failed', 'missing'].includes(
      workflows.find((source) => source.id === d.workflowId)?.status ?? 'missing'
    )
  )
  const stage = w?.stages[w.currentStageIndex]
  const permission = useAppStore(
    (s) => stage && s.pendingPermissionsBySession[stage.sessionId]?.length
  )
  if (!w || !stage) return <p className="text-xs text-muted-foreground">Workflow unavailable</p>
  const stopped = stage.error === 'Stopped by user.'
  const waiting = Boolean(permission) || w.status === 'waiting_approval'
  const label = permission
    ? 'Permission needed'
    : waiting
      ? 'Approval needed'
      : stopped
        ? 'Stopped'
        : w.status === 'failed'
          ? 'Failed'
          : w.status === 'completed'
            ? 'Completed'
            : w.status === 'running'
              ? 'Running'
              : w.dependencies?.length
                ? blocked
                  ? 'Blocked'
                  : 'Queued'
                : 'Draft'
  const Icon = waiting
    ? Clock
    : stopped
      ? PauseCircle
      : w.status === 'completed'
        ? CircleCheck
        : w.status === 'failed'
          ? CircleAlert
          : w.status === 'running'
            ? Loader2
            : Clock
  const color = waiting
    ? 'text-primary'
    : stopped
      ? 'text-muted-foreground'
      : w.status === 'failed'
        ? 'text-destructive'
        : w.status === 'completed'
          ? 'text-status-success'
          : 'text-agent-working'
  return (
    <button
      onClick={() => void open(id)}
      className="group w-full space-y-2.5 rounded-xl border border-border bg-card px-4 py-3 text-left text-xs transition-colors hover:border-primary/50"
    >
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{w.title}</div>
          <div className="mt-1 truncate text-muted-foreground">
            {project?.name} · {w.currentStageIndex + 1}/{w.stages.length} · {stage.name}
          </div>
        </div>
        <span className={'flex items-center gap-1.5 font-medium ' + color}>
          <Icon className={'size-3.5 ' + (Icon === Loader2 ? 'animate-spin' : '')} />
          {label}
        </span>
        <ArrowUpRight className="size-4 text-muted-foreground group-hover:text-primary" />
      </div>
      {w.status === 'draft' && pending.length > 0 && (
        <p className="text-muted-foreground">
          Waiting for {pending.map((d) => d.title).join(', ')}
        </p>
      )}
      <WorkflowMetrics stages={w.stages} />
      <div className="flex gap-1" aria-label="Workflow stages">
        {w.stages.map((step, k) => (
          <span
            key={step.id}
            title={step.name + ' · ' + step.status.replace('_', ' ')}
            className={
              'h-1 flex-1 rounded-full ' +
              (step.status === 'completed'
                ? 'bg-status-success'
                : k === w.currentStageIndex && step.status !== 'pending'
                  ? color + ' bg-current'
                  : 'bg-muted')
            }
          />
        ))}
      </div>
      {(w.worktreeBranch || waiting || stage.diffSummary || stage.error) && (
        <div className="flex items-center gap-2 text-muted-foreground">
          {w.worktreeBranch && (
            <span className="flex min-w-0 items-center gap-1">
              <GitBranch className="size-3 shrink-0" />
              <span className="truncate">{w.worktreeBranch}</span>
            </span>
          )}
          {waiting ? (
            <span className="ml-auto text-primary">Open to review</span>
          ) : stage.error && !stopped ? (
            <span className="min-w-0 flex-1 truncate text-destructive">{stage.error}</span>
          ) : stage.diffSummary ? (
            <span className="ml-auto">
              {stage.diffSummary.filesChanged} files · +{stage.diffSummary.additions} −
              {stage.diffSummary.deletions}
            </span>
          ) : null}
        </div>
      )}
    </button>
  )
}

export function Proposal({
  items,
  index,
  run
}: {
  items: KingItem[]
  index: number
  run: (cmd: KingCommand) => void
}) {
  const king = useAppStore((s) => s.king)!
  const projects = useAppStore((s) => s.projects)
  const templates = useAppStore((s) => s.workflowTemplates)
  const agents = useAppStore((s) => s.agents)
  const workflows = useAppStore(s => s.workflows)
  const runs = workflows.filter(w => items.some(item => item.workflowId === w.id))
  const [changedItems, setChanges] = useState<KingItem[]>()
  const changes = changedItems?.some((item, n) => {
    const saved = items.filter((i) => !i.workflowId && !i.launching)[n]
    return (
      saved &&
      saved.id === item.id &&
      (JSON.stringify(item.dependencies) !== JSON.stringify(saved.dependencies) ||
        (['title', 'goal', 'templateId', 'included', 'worktree', 'branch'] as const).some(
          (k) => item[k] !== saved[k]
        ))
    )
  })
    ? changedItems
    : undefined
  const drafts = changes ?? items.filter((i) => !i.workflowId && !i.launching)
  const count = drafts.filter((i) => i.included).length
  return (
    <div className="mt-3 space-y-2">
      {runs.length > 1 && (
        <div className="flex items-center gap-2 text-xs">
          Combined stage time and usage <WorkflowMetrics stages={runs.flatMap(w => w.stages)} />
        </div>
      )}
      {items.map((i) =>
        i.workflowId ? (
          <div key={i.id}>
            <RunRow id={i.workflowId} />
            {i.error && <p role="alert">{i.error}</p>}
          </div>
        ) : i.launching ? (
          <p key={i.id}>{i.error || 'Creating workflow…'}</p>
        ) : null
      )}
      {(drafts.length > 0 || items.some((i) => i.launching)) && (
        <fieldset
          disabled={king.busy}
          className="space-y-3 rounded-2xl border border-border bg-card p-4 text-xs"
        >
          <h3 className="font-semibold">Workflow proposal</h3>
          {drafts.map((i, n) => {
            const project = projects.find((p) => p.id === i.projectId)
            const template = templates.find((t) => t.id === i.templateId)
            const update = (patch: Partial<KingItem>) =>
              setChanges(drafts.map((d, k) => (k === n ? { ...d, ...patch } : d)))
            return (
              <div key={i.id} className="space-y-2 border-t border-border pt-3">
                <label className="flex items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    checked={i.included}
                    onChange={(e) => update({ included: e.target.checked })}
                  />
                  {project?.name}
                  <span className="truncate font-normal text-muted-foreground">
                    {project?.path}
                  </span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    aria-label="Workflow title"
                    className={field}
                    value={i.title}
                    onChange={(e) => update({ title: e.target.value })}
                  />
                  <select
                    aria-label="Template"
                    className={field}
                    value={i.templateId}
                    onChange={(e) =>
                      update({
                        templateId: e.target.value,
                        rationale: 'Template selected manually.'
                      })
                    }
                  >
                    {!template && <option value={i.templateId}>Unavailable</option>}
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="text-muted-foreground">{i.rationale}</p>
                <textarea
                  aria-label="Workflow goal"
                  className={field + ' w-full'}
                  rows={4}
                  value={i.goal}
                  onChange={(e) => update({ goal: e.target.value })}
                />
                {items.length > 1 && (
                  <div className="space-y-1.5 rounded-lg bg-muted/50 p-2.5">
                    <p className="font-medium">
                      {i.dependencies?.length ? 'Wait for completion' : 'Start in parallel'}
                    </p>
                    {items
                      .filter((other) => other.id !== i.id)
                      .map((other) => {
                        const edge = i.dependencies?.find((d) => d.projectId === other.projectId)
                        const rest =
                          i.dependencies?.filter((d) => d.projectId !== other.projectId) ?? []
                        const name =
                          projects.find((p) => p.id === other.projectId)?.name ?? other.title
                        return (
                          <div key={other.id} className="flex items-center gap-2">
                            <span className="min-w-0 flex-1 truncate" title={other.title}>
                              {name} · {other.title}
                            </span>
                            <select
                              aria-label={'Dependency on ' + name}
                              className={field}
                              value={!edge ? 'parallel' : edge.shareResult ? 'share' : 'wait'}
                              onChange={(e) => {
                                const mode = e.target.value
                                update({
                                  dependencies:
                                    mode === 'parallel'
                                      ? rest
                                      : [
                                          ...rest,
                                          {
                                            projectId: other.projectId,
                                            shareResult: mode === 'share'
                                          }
                                        ]
                                })
                              }}
                            >
                              <option value="parallel">No dependency</option>
                              <option value="wait">Wait only</option>
                              <option value="share">Wait and receive final reply</option>
                            </select>
                          </div>
                        )
                      })}
                    {i.dependencies?.some((d) => d.shareResult) && (
                      <p className="text-muted-foreground">
                        This workflow will receive up to 8,000 characters of final replies from the
                        selected sources.
                      </p>
                    )}
                  </div>
                )}
                <ol className="space-y-1 text-muted-foreground">
                  {template?.stages.map((s, k) => {
                    const a = agents.find((a) => a.id === s.agentId)
                    return (
                      <li key={k}>
                        {k + 1}. {s.name} · {a?.name ?? 'Default'} · {a?.harnessId ?? s.harnessId} /{' '}
                        {s.model || a?.model || 'default'} · {a?.permissionMode ?? s.permissionMode}{' '}
                        · {s.gate} gate
                      </li>
                    )
                  })}
                </ol>
                <div className="flex items-center gap-3">
                  {project?.isGitRepo && (
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={i.worktree}
                        onChange={(e) => update({ worktree: e.target.checked })}
                      />{' '}
                      Isolated worktree
                    </label>
                  )}
                  {i.worktree ? (
                    <>
                      <GitBranch className="size-3" />
                      <input
                        aria-label="Branch"
                        className={field + ' flex-1'}
                        value={i.branch}
                        onChange={(e) => update({ branch: e.target.value })}
                      />
                    </>
                  ) : (
                    <span>Runs directly in this project</span>
                  )}
                </div>
                {!king.selected.includes(i.projectId) && <p>Select this project to continue.</p>}
                {i.error && (
                  <p role="alert" className="break-words text-destructive">
                    {i.error}
                  </p>
                )}
              </div>
            )
          })}
          <div className="flex justify-end gap-2">
            <button className={secondary} onClick={() => run({ type: 'discard', index })}>
              Discard
            </button>
            {changes ? (
              <button
                className={primary}
                onClick={() => {
                  run({ type: 'edit', index, items: changes })
                }}
              >
                Save changes
              </button>
            ) : (
              <button
                className={primary + ' flex items-center gap-2'}
                disabled={
                  !count || drafts.some((i) => i.included && !king.selected.includes(i.projectId))
                }
                onClick={() => run({ type: 'start', index })}
              >
                <Play className="size-3" />
                Start {count} workflow{count !== 1 ? 's' : ''}
              </button>
            )}
          </div>
        </fieldset>
      )}
    </div>
  )
}
