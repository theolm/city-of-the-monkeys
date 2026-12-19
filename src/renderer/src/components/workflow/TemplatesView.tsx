import { useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Check,
  LayoutTemplate,
  PanelLeft,
  Plus,
  Save,
  Trash2
} from 'lucide-react'
import type { StageGateMode, WorkflowStageDraft, WorkflowTemplate } from '@shared/types'
import { useAppStore } from '@/store/app-store'
import { cn } from '@/lib/cn'
import { getModelLabel } from '@/lib/models'

export function TemplatesView(): React.JSX.Element {
  const templates = useAppStore((s) => s.workflowTemplates)
  const agents = useAppStore((s) => s.agents)
  const harnesses = useAppStore((s) => s.harnesses)
  const saveWorkflowTemplate = useAppStore((s) => s.saveWorkflowTemplate)
  const deleteWorkflowTemplate = useAppStore((s) => s.deleteWorkflowTemplate)
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed)
  const toggleSidebar = useAppStore((s) => s.toggleSidebar)

  const defaultAgent = agents[0]

  const createEmptyTemplate = (): WorkflowTemplate => ({
    id: '',
    name: '',
    description: '',
    builtIn: false,
    stages: [
      {
        id: `stage-${Date.now()}`,
        name: defaultAgent?.name ?? 'Stage 1',
        agentId: defaultAgent?.id,
        harnessId: defaultAgent?.harnessId ?? 'antigravity',
        model: defaultAgent?.model,
        permissionMode: defaultAgent?.permissionMode ?? 'ask',
        instruction: '',
        gate: 'human',
        includeGitDiff: false
      }
    ]
  })

  const [selectedId, setSelectedId] = useState<string | null>(templates[0]?.id ?? null)
  const [draft, setDraft] = useState<WorkflowTemplate>(() =>
    templates[0] ? structuredClone(templates[0]) : createEmptyTemplate()
  )
  const [savedNotice, setSavedNotice] = useState(false)

  const selectTemplate = (tpl: WorkflowTemplate): void => {
    setSelectedId(tpl.id)
    setDraft(structuredClone(tpl))
    setSavedNotice(false)
  }

  const handleNew = (): void => {
    setSelectedId(null)
    setDraft(createEmptyTemplate())
    setSavedNotice(false)
  }

  const updateStage = (idx: number, patch: Partial<WorkflowStageDraft>): void => {
    setDraft((prev) => ({
      ...prev,
      stages: prev.stages.map((s, i) => (i === idx ? { ...s, ...patch } : s))
    }))
  }

  const assignAgentToStage = (idx: number, agentId: string): void => {
    const agent = agents.find((a) => a.id === agentId)
    if (!agent) return
    updateStage(idx, {
      agentId: agent.id,
      harnessId: agent.harnessId,
      model: agent.model,
      permissionMode: agent.permissionMode
    })
  }

  const addStage = (): void => {
    const fallback = agents[draft.stages.length % Math.max(1, agents.length)] ?? defaultAgent
    setDraft((prev) => ({
      ...prev,
      stages: [
        ...prev.stages,
        {
          id: `stage-${Date.now()}`,
          name: fallback?.name ?? `Stage ${prev.stages.length + 1}`,
          agentId: fallback?.id,
          harnessId: fallback?.harnessId ?? 'antigravity',
          model: fallback?.model,
          permissionMode: fallback?.permissionMode ?? 'ask',
          instruction: '',
          gate: 'human',
          includeGitDiff: prev.stages.length > 0
        }
      ]
    }))
  }

  const removeStage = (idx: number): void => {
    if (draft.stages.length <= 1) return
    setDraft((prev) => ({
      ...prev,
      stages: prev.stages.filter((_, i) => i !== idx)
    }))
  }

  const moveStage = (idx: number, delta: -1 | 1): void => {
    const nextIdx = idx + delta
    if (nextIdx < 0 || nextIdx >= draft.stages.length) return
    setDraft((prev) => {
      const stages = [...prev.stages]
      const [item] = stages.splice(idx, 1)
      stages.splice(nextIdx, 0, item)
      return { ...prev, stages }
    })
  }

  const handleSave = async (): Promise<void> => {
    if (!draft.name.trim() || draft.stages.length === 0) return
    const id = draft.builtIn ? `tpl-${Date.now()}` : draft.id || `tpl-${Date.now()}`
    await saveWorkflowTemplate({
      ...draft,
      id,
      name: draft.builtIn ? `${draft.name.trim()} (Custom)` : draft.name.trim(),
      description: draft.description.trim(),
      builtIn: false
    })
    setSelectedId(id)
    setSavedNotice(true)
    setTimeout(() => setSavedNotice(false), 2000)
  }

  const handleDelete = async (): Promise<void> => {
    if (!draft.id || draft.builtIn) return
    await deleteWorkflowTemplate(draft.id)
    const remaining = templates.filter((t) => t.id !== draft.id)
    if (remaining[0]) {
      selectTemplate(remaining[0])
    } else {
      handleNew()
    }
  }

  return (
    <main className="flex h-full flex-1 flex-col overflow-hidden bg-background">
      <header
        className={cn(
          'app-drag-region flex h-12 shrink-0 items-center justify-between border-b border-border px-5',
          sidebarCollapsed && 'pl-[124px]'
        )}
      >
        <div className="flex items-center gap-2">
          {sidebarCollapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              title="Show sidebar"
              className="app-no-drag inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <PanelLeft className="size-4" />
            </button>
          )}
          <LayoutTemplate className="size-3.5 text-muted-foreground" />
          <span className="text-xs font-semibold text-foreground">Workflow Templates</span>
          <span className="rounded-full border border-border bg-card px-1.5 py-0.25 font-mono text-3xs text-muted-foreground">
            {templates.length}
          </span>
        </div>
        <button
          type="button"
          onClick={handleNew}
          className="app-no-drag inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
        >
          <Plus className="size-3.5" />
          <span>New Template</span>
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Left list */}
        <div className="scrollbar-sleek w-60 shrink-0 overflow-y-auto border-r border-border bg-card/40 p-2">
          <div className="space-y-1">
            {templates.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => selectTemplate(tpl)}
                className={cn(
                  'flex w-full flex-col rounded-lg border px-2.5 py-2 text-left transition-colors',
                  tpl.id === selectedId
                    ? 'border-ring bg-accent text-foreground'
                    : 'border-transparent text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                )}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="truncate text-xs font-medium text-foreground">{tpl.name}</span>
                  <span className="shrink-0 font-mono text-3xs text-muted-foreground">
                    {tpl.stages.length} stg
                  </span>
                </div>
                {tpl.description && (
                  <span className="mt-0.5 line-clamp-2 text-3xs text-muted-foreground">
                    {tpl.description}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        {/* Right editor */}
        <div className="scrollbar-sleek flex-1 overflow-y-auto px-6 py-5">
          <div className="mx-auto max-w-2xl space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  {draft.id ? draft.name : 'Create Workflow Template'}
                </h2>
                <p className="text-2xs text-muted-foreground">
                  Compose reusable pipelines by assigning your configured Agents to each stage.
                </p>
              </div>
              {draft.id && !draft.builtIn && (
                <button
                  type="button"
                  onClick={() => void handleDelete()}
                  className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-muted-foreground hover:border-destructive/40 hover:text-destructive"
                >
                  <Trash2 className="size-3" />
                  <span>Delete</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">
                  Template Name
                </label>
                <input
                  type="text"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder="e.g. Plan → Build → QA"
                  className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">
                  Description
                </label>
                <input
                  type="text"
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  placeholder="When to use this workflow..."
                  className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
                />
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Stages ({draft.stages.length})
                </span>
                <button
                  type="button"
                  onClick={addStage}
                  className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-2xs font-medium text-foreground hover:bg-accent"
                >
                  <Plus className="size-3" />
                  <span>Add Stage</span>
                </button>
              </div>

              <div className="space-y-2.5">
                {draft.stages.map((stage, idx) => {
                  const selectedAgent = agents.find((a) => a.id === stage.agentId)
                  return (
                    <div
                      key={stage.id}
                      className="rounded-xl border border-border bg-card/50 p-3"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex size-5 items-center justify-center rounded-full bg-muted font-mono text-3xs font-semibold text-muted-foreground">
                          {idx + 1}
                        </span>

                        <input
                          type="text"
                          value={stage.name}
                          onChange={(e) => updateStage(idx, { name: e.target.value })}
                          placeholder="Stage name"
                          className="min-w-28 flex-1 rounded-md border border-input bg-background px-2 py-1 text-xs font-medium text-foreground focus:border-ring focus:outline-none"
                        />

                        <select
                          value={stage.agentId ?? ''}
                          onChange={(e) => assignAgentToStage(idx, e.target.value)}
                          className="rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground focus:border-ring focus:outline-none"
                        >
                          {!stage.agentId && <option value="">Select Agent...</option>}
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

                        {idx < draft.stages.length - 1 && (
                          <select
                            value={stage.gate}
                            onChange={(e) =>
                              updateStage(idx, { gate: e.target.value as StageGateMode })
                            }
                            className="rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground focus:border-ring focus:outline-none"
                          >
                            <option value="human">Human gate</option>
                            <option value="auto">Auto-advance</option>
                          </select>
                        )}

                        <div className="ml-auto flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => moveStage(idx, -1)}
                            disabled={idx === 0}
                            className="rounded p-1 text-muted-foreground hover:bg-accent disabled:opacity-30"
                          >
                            <ArrowUp className="size-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveStage(idx, 1)}
                            disabled={idx === draft.stages.length - 1}
                            className="rounded p-1 text-muted-foreground hover:bg-accent disabled:opacity-30"
                          >
                            <ArrowDown className="size-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeStage(idx)}
                            disabled={draft.stages.length <= 1}
                            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-destructive disabled:opacity-30"
                          >
                            <Trash2 className="size-3" />
                          </button>
                        </div>
                      </div>

                      {selectedAgent && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-3xs text-muted-foreground">
                          <span>Harness: {selectedAgent.harnessId}</span>
                          {selectedAgent.model && (
                            <span>
                              · Model:{' '}
                              {getModelLabel(
                                harnesses,
                                selectedAgent.harnessId,
                                selectedAgent.model
                              )}
                            </span>
                          )}
                          <span>· Tools: {selectedAgent.permissionMode}</span>
                          {selectedAgent.skillIds.length > 0 && (
                            <span>· {selectedAgent.skillIds.length} skills</span>
                          )}
                          {selectedAgent.mcpServerIds.length > 0 && (
                            <span>· {selectedAgent.mcpServerIds.length} MCP</span>
                          )}
                        </div>
                      )}

                      <textarea
                        rows={2}
                        value={stage.instruction}
                        onChange={(e) => updateStage(idx, { instruction: e.target.value })}
                        placeholder="Optional stage-specific instruction (appended to the Agent's system prompt)..."
                        className="mt-2 w-full resize-none rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
                      />

                      <label className="mt-1.5 inline-flex cursor-pointer items-center gap-1.5 text-3xs text-muted-foreground">
                        <input
                          type="checkbox"
                          checked={stage.includeGitDiff}
                          onChange={(e) =>
                            updateStage(idx, { includeGitDiff: e.target.checked })
                          }
                          className="rounded border-input"
                        />
                        <span>Include git status &amp; diff in stage handoff</span>
                      </label>
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              {savedNotice && (
                <span className="inline-flex items-center gap-1 text-xs text-status-success">
                  <Check className="size-3.5" />
                  Saved
                </span>
              )}
              <button
                type="button"
                disabled={!draft.name.trim()}
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                <Save className="size-3.5" />
                <span>{draft.builtIn ? 'Save as Custom Copy' : 'Save Template'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </main>
  )
}
