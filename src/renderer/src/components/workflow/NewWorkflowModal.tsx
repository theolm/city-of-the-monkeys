import { useMemo, useState } from 'react'
import { Bot, GitBranch, Layers, LayoutTemplate, Play, X } from 'lucide-react'
import type { HarnessId, WorkflowStageDraft } from '@shared/types'
import { useAppStore } from '@/store/app-store'
import { getModelLabel } from '@/lib/models'
import { cn } from '@/lib/cn'

export function NewWorkflowModal(): React.JSX.Element | null {
  const projectId = useAppStore((s) => s.workflowModalProjectId)
  const projects = useAppStore((s) => s.projects)
  const harnesses = useAppStore((s) => s.harnesses)
  const templates = useAppStore((s) => s.workflowTemplates)
  const agents = useAppStore((s) => s.agents)
  const closeWorkflowModal = useAppStore((s) => s.closeWorkflowModal)
  const createWorkflow = useAppStore((s) => s.createWorkflow)
  const setActiveView = useAppStore((s) => s.setActiveView)

  const defaultInstalledHarness: HarnessId = useMemo(
    () => harnesses.find((h) => h.installed)?.id ?? 'antigravity',
    [harnesses]
  )

  const source = useAppStore(s => s.workflows.find(w => w.id === s.workflowSourceId))
  const sessions = useAppStore(s => s.sessions)
  const initialTemplate = source ? templates.find(t => t.id === source.templateId) : templates[0]
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    initialTemplate?.id ?? ''
  )
  const [goal, setGoal] = useState(source?.goal ?? '')
  const [title, setTitle] = useState(source ? `Copy of ${source.title}` : '')
  const [useWorktree, setUseWorktree] = useState(Boolean(source?.worktreePath))
  const [worktreeBranch, setWorktreeBranch] = useState(source?.worktreeBranch ? `copy/${source.worktreeBranch}` : '')
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [stages, setStages] = useState<WorkflowStageDraft[]>(() => {
    if (source) return source.stages.map(stage => {
      const session = sessions.find(s => s.id === stage.sessionId)
      const agent = agents.find(a => a.id === stage.agentId && a.harnessId === stage.harnessId)
      return {
        id: crypto.randomUUID(),
        name: stage.name,
        agentId: agent?.id,
        harnessId: stage.harnessId,
        model: session?.model ?? stage.model,
        permissionMode: stage.permissionMode,
        instruction: stage.instruction,
        gate: stage.gate,
        includeGitDiff: stage.includeGitDiff
      }
    })
    return initialTemplate
      ? initialTemplate.stages.map((st) => ({
          ...st,
          id: `${st.id}-${Math.random().toString(36).slice(2, 7)}`,
          harnessId: harnesses.find((h) => h.id === st.harnessId)?.installed
            ? st.harnessId
            : defaultInstalledHarness
        }))
      : []
  })

  if (!projectId) return null
  const project = projects.find((p) => p.id === projectId)
  if (!project) return null

  const applyTemplate = (templateId: string): void => {
    const tpl = templates.find((t) => t.id === templateId)
    if (!tpl) return
    setSelectedTemplateId(templateId)
    setStages(
      tpl.stages.map((st) => ({
        ...st,
        id: `${st.id}-${Math.random().toString(36).slice(2, 7)}`
      }))
    )
  }

  const assignAgent = (idx: number, agentId: string): void => {
    const agent = agents.find((a) => a.id === agentId)
    if (!agent) return
    setStages((prev) =>
      prev.map((s, i) =>
        i === idx
          ? {
              ...s,
              agentId: agent.id,
              harnessId: agent.harnessId,
              model: agent.model,
              permissionMode: agent.permissionMode
            }
          : s
      )
    )
  }

  const handleOpenLibrary = (view: 'agents' | 'templates'): void => {
    closeWorkflowModal()
    setActiveView(view)
  }

  const handleCreate = async (): Promise<void> => {
    if (!goal.trim() || stages.length === 0 || submitting) return
    setSubmitting(true)
    setSubmitError(null)
    try {
      await createWorkflow({
        projectId,
        title: title.trim() || undefined,
        goal: goal.trim(),
        templateId: selectedTemplateId || undefined,
        useWorktree: project.isGitRepo ? useWorktree : false,
        worktreeBranch: worktreeBranch.trim() || undefined,
        stages,
        autoStart: true
      })
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : String(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[86vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Layers className="size-4 text-muted-foreground" />
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                {source ? 'Duplicate workflow' : 'Start workflow'} in {project.name}
              </h2>
              <p className="text-2xs text-muted-foreground">
                Pick a template, describe the goal, and assign Agents to each stage.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeWorkflowModal}
            className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Body */}
        <div className="scrollbar-sleek flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Template picker */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                Template
              </label>
              <button
                type="button"
                onClick={() => handleOpenLibrary('templates')}
                className="inline-flex items-center gap-1 text-2xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
              >
                <LayoutTemplate className="size-3" />
                <span>Manage Templates</span>
              </button>
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
              {templates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl.id)}
                  className={cn(
                    'rounded-lg border p-2.5 text-left transition-colors',
                    selectedTemplateId === tpl.id
                      ? 'border-ring bg-accent/60'
                      : 'border-border bg-background/40 hover:bg-accent/30'
                  )}
                >
                  <div className="truncate text-xs font-medium text-foreground">{tpl.name}</div>
                  <div className="mt-0.5 line-clamp-2 text-3xs text-muted-foreground">
                    {tpl.description}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Goal & Optional Title */}
          <div className="space-y-2.5">
            <div>
              <label className="mb-1 block text-xs font-medium text-foreground">Goal</label>
              <textarea
                rows={3}
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="Describe what the agents should build, fix, or audit..."
                className="w-full resize-none rounded-lg border border-input bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Title (optional)
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Refactor OAuth login"
                className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
              />
            </div>

            {project.isGitRepo && (
              <div className="rounded-lg border border-border bg-background/40 p-2.5">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
                  <input
                    type="checkbox"
                    checked={useWorktree}
                    onChange={(e) => setUseWorktree(e.target.checked)}
                    className="rounded border-input"
                  />
                  <GitBranch className="size-3.5 text-muted-foreground" />
                  <span className="font-medium">Isolate in Git Worktree (dedicated branch)</span>
                </label>
                {useWorktree && (
                  <div className="mt-2 pl-5">
                    <input
                      type="text"
                      value={worktreeBranch}
                      onChange={(e) => setWorktreeBranch(e.target.value)}
                      placeholder="Branch name (optional, e.g. wf/refactor-auth)"
                      className="w-full rounded-md border border-input bg-background px-2.5 py-1 font-mono text-2xs text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Compact Stage -> Agent assignment */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                Pipeline Stages ({stages.length})
              </span>
              <button
                type="button"
                onClick={() => handleOpenLibrary('agents')}
                className="inline-flex items-center gap-1 text-2xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
              >
                <Bot className="size-3" />
                <span>Manage Agents</span>
              </button>
            </div>

            <div className="space-y-1.5">
              {stages.map((stage, idx) => {
                const harnessInfo = harnesses.find((h) => h.id === stage.harnessId)
                return (
                  <div
                    key={stage.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background/50 px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-muted font-mono text-3xs font-semibold text-muted-foreground">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium text-foreground">
                          {stage.name}
                        </div>
                        <div className="text-3xs text-muted-foreground">
                          {stage.gate === 'human' ? 'Human gate' : 'Auto-advance'}
                          {stage.includeGitDiff ? ' · Git diff' : ''}
                          {harnessInfo && !harnessInfo.installed && (
                            <span className="ml-1 text-agent-question">
                              · {harnessInfo.binaryName} missing
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <select
                      value={stage.agentId ?? ''}
                      onChange={(e) => assignAgent(idx, e.target.value)}
                      className="max-w-52 rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground focus:border-ring focus:outline-none"
                    >
                      {!stage.agentId && (
                        <option value="">Default ({stage.harnessId})</option>
                      )}
                      {agents.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({a.harnessId}
                          {a.model
                            ? ` · ${getModelLabel(harnesses, a.harnessId, a.model)}`
                            : ''}
                          )
                        </option>
                      ))}
                    </select>
                  </div>
                )
              })}
            </div>
          </div>

          {submitError && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {submitError}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
          <button
            type="button"
            onClick={closeWorkflowModal}
            className="rounded-md border border-border px-3 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!goal.trim() || stages.length === 0 || submitting}
            onClick={() => void handleCreate()}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Play className="size-3 fill-current" />
            <span>{submitting ? 'Starting...' : 'Start Workflow'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
