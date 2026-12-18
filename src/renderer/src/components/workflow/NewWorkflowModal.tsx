import { useMemo, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  GitBranch,
  Layers,
  Play,
  Plus,
  Trash2,
  X
} from 'lucide-react'
import type { HarnessId, PermissionMode, StageGateMode, WorkflowStageDraft } from '@shared/types'
import { useAppStore } from '@/store/app-store'
import { cn } from '@/lib/cn'

export function NewWorkflowModal(): React.JSX.Element | null {
  const projectId = useAppStore((s) => s.workflowModalProjectId)
  const projects = useAppStore((s) => s.projects)
  const harnesses = useAppStore((s) => s.harnesses)
  const templates = useAppStore((s) => s.workflowTemplates)
  const closeWorkflowModal = useAppStore((s) => s.closeWorkflowModal)
  const createWorkflow = useAppStore((s) => s.createWorkflow)
  const saveWorkflowTemplate = useAppStore((s) => s.saveWorkflowTemplate)
  const deleteWorkflowTemplate = useAppStore((s) => s.deleteWorkflowTemplate)

  const defaultInstalledHarness: HarnessId = useMemo(
    () => harnesses.find((h) => h.installed)?.id ?? 'antigravity',
    [harnesses]
  )

  const initialTemplate = templates[0]
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    initialTemplate?.id ?? ''
  )
  const [goal, setGoal] = useState('')
  const [title, setTitle] = useState('')
  const [useWorktree, setUseWorktree] = useState(false)
  const [worktreeBranch, setWorktreeBranch] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [stages, setStages] = useState<WorkflowStageDraft[]>(() =>
    initialTemplate
      ? initialTemplate.stages.map((st) => ({
          ...st,
          id: `${st.id}-${Math.random().toString(36).slice(2, 7)}`,
          harnessId: harnesses.find((h) => h.id === st.harnessId)?.installed
            ? st.harnessId
            : defaultInstalledHarness
        }))
      : [
          {
            id: 'stage-1',
            name: 'Planejar',
            harnessId: defaultInstalledHarness,
            permissionMode: 'ask',
            instruction: 'Analise o repositório e proponha um plano claro.',
            gate: 'human',
            includeGitDiff: false
          }
        ]
  )
  const [templateSavedNotice, setTemplateSavedNotice] = useState(false)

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

  const updateStage = (idx: number, patch: Partial<WorkflowStageDraft>): void => {
    setStages((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)))
  }

  const addStage = (): void => {
    setStages((prev) => [
      ...prev,
      {
        id: `stage-${Date.now()}`,
        name: `Etapa ${prev.length + 1}`,
        harnessId: defaultInstalledHarness,
        permissionMode: 'ask',
        instruction: '',
        gate: 'human',
        includeGitDiff: prev.length > 0
      }
    ])
  }

  const removeStage = (idx: number): void => {
    if (stages.length <= 1) return
    setStages((prev) => prev.filter((_, i) => i !== idx))
  }

  const moveStage = (idx: number, delta: -1 | 1): void => {
    const nextIdx = idx + delta
    if (nextIdx < 0 || nextIdx >= stages.length) return
    setStages((prev) => {
      const copy = [...prev]
      const [item] = copy.splice(idx, 1)
      copy.splice(nextIdx, 0, item)
      return copy
    })
  }

  const handleSaveTemplate = async (): Promise<void> => {
    const name = title.trim() || stages.map((s) => s.name).join(' → ')
    await saveWorkflowTemplate({
      id: `tpl-${Date.now()}`,
      name,
      description: `Pipeline customizado (${stages.length} etapas)`,
      stages
    })
    setTemplateSavedNotice(true)
    setTimeout(() => setTemplateSavedNotice(false), 2000)
  }

  const handleCreate = async (autoStart: boolean): Promise<void> => {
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
        autoStart
      })
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : String(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Layers className="size-4 text-muted-foreground" />
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Novo Workflow em {project.name}
              </h2>
              <p className="text-2xs text-muted-foreground">
                Encadeie etapas entre diferentes harnesses com passagem automática de contexto.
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
          {/* Templates */}
          <div>
            <label className="mb-1.5 block text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
              Template
            </label>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
              {templates.map((tpl) => (
                <div
                  key={tpl.id}
                  onClick={() => applyTemplate(tpl.id)}
                  className={cn(
                    'group relative cursor-pointer rounded-lg border p-2.5 text-left transition-colors',
                    selectedTemplateId === tpl.id
                      ? 'border-ring bg-accent/60'
                      : 'border-border bg-background/40 hover:bg-accent/30'
                  )}
                >
                  <div className="flex items-center justify-between gap-1">
                    <div className="truncate text-xs font-medium text-foreground">{tpl.name}</div>
                    {!tpl.builtIn && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          void deleteWorkflowTemplate(tpl.id)
                        }}
                        title="Excluir template customizado"
                        className="rounded p-0.5 text-muted-foreground opacity-0 hover:text-destructive group-hover:opacity-100"
                      >
                        <Trash2 className="size-3" />
                      </button>
                    )}
                  </div>
                  <div className="mt-0.5 line-clamp-2 text-3xs text-muted-foreground">
                    {tpl.description}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Goal & Optional Title */}
          <div className="space-y-2.5">
            <div>
              <label className="mb-1 block text-xs font-medium text-foreground">
                Objetivo da tarefa
              </label>
              <textarea
                rows={3}
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="Descreva o que os agentes devem construir, corrigir ou analisar neste repositório..."
                className="w-full resize-none rounded-lg border border-input bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Título (opcional)
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: Refatorar autenticação OAuth"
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
                  <span className="font-medium">Isolar em Git Worktree (branch própria)</span>
                </label>
                {useWorktree && (
                  <div className="mt-2 pl-5">
                    <input
                      type="text"
                      value={worktreeBranch}
                      onChange={(e) => setWorktreeBranch(e.target.value)}
                      placeholder="Nome da branch (opcional, ex.: wf/refatorar-auth)"
                      className="w-full rounded-md border border-input bg-background px-2.5 py-1 font-mono text-2xs text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
                    />
                  </div>
                )}
              </div>
            )}

            {submitError && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {submitError}
              </div>
            )}
          </div>

          {/* Stages editor */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                Etapas ({stages.length})
              </span>
              <button
                type="button"
                onClick={addStage}
                className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-2xs font-medium text-foreground hover:bg-accent"
              >
                <Plus className="size-3" />
                Adicionar etapa
              </button>
            </div>

            <div className="space-y-2.5">
              {stages.map((stage, idx) => {
                const harnessInfo = harnesses.find((h) => h.id === stage.harnessId)
                return (
                  <div
                    key={stage.id}
                    className="rounded-lg border border-border bg-background/50 p-3"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex size-5 items-center justify-center rounded-full bg-muted font-mono text-3xs font-semibold text-muted-foreground">
                        {idx + 1}
                      </span>

                      <input
                        type="text"
                        value={stage.name}
                        onChange={(e) => updateStage(idx, { name: e.target.value })}
                        className="min-w-28 flex-1 rounded-md border border-input bg-background px-2 py-1 text-xs font-medium text-foreground focus:border-ring focus:outline-none"
                        placeholder="Nome da etapa"
                      />

                      {/* Harness selector */}
                      <select
                        value={stage.harnessId}
                        onChange={(e) =>
                          updateStage(idx, { harnessId: e.target.value as HarnessId })
                        }
                        className="rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground focus:border-ring focus:outline-none"
                      >
                        {harnesses.map((h) => (
                          <option key={h.id} value={h.id}>
                            {h.label} {h.installed ? '●' : '(não instalado)'}
                          </option>
                        ))}
                      </select>

                      {/* Permission selector */}
                      <select
                        value={stage.permissionMode}
                        onChange={(e) =>
                          updateStage(idx, {
                            permissionMode: e.target.value as PermissionMode
                          })
                        }
                        className="rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground focus:border-ring focus:outline-none"
                      >
                        <option value="ask">Aprovar tools</option>
                        <option value="auto">Auto-approve</option>
                      </select>

                      {/* Gate selector (for non-final stages) */}
                      {idx < stages.length - 1 && (
                        <select
                          value={stage.gate}
                          onChange={(e) =>
                            updateStage(idx, { gate: e.target.value as StageGateMode })
                          }
                          className="rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground focus:border-ring focus:outline-none"
                        >
                          <option value="human">Pausar p/ aprovar</option>
                          <option value="auto">Avançar auto</option>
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
                          disabled={idx === stages.length - 1}
                          className="rounded p-1 text-muted-foreground hover:bg-accent disabled:opacity-30"
                        >
                          <ArrowDown className="size-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeStage(idx)}
                          disabled={stages.length <= 1}
                          className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-destructive disabled:opacity-30"
                        >
                          <Trash2 className="size-3" />
                        </button>
                      </div>
                    </div>

                    <textarea
                      rows={2}
                      value={stage.instruction}
                      onChange={(e) => updateStage(idx, { instruction: e.target.value })}
                      placeholder="Instrução específica para o agente nesta etapa..."
                      className="mt-2 w-full resize-none rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
                    />

                    <div className="mt-1.5 flex items-center justify-between text-3xs text-muted-foreground">
                      <label className="inline-flex cursor-pointer items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={stage.includeGitDiff}
                          onChange={(e) =>
                            updateStage(idx, { includeGitDiff: e.target.checked })
                          }
                          className="rounded border-input"
                        />
                        <span>Incluir git status + git diff no handoff desta etapa</span>
                      </label>
                      {harnessInfo && !harnessInfo.installed && (
                        <span className="text-agent-question">
                          CLI "{harnessInfo.binaryName}" não encontrado no PATH
                        </span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-border px-5 py-3">
          <button
            type="button"
            onClick={() => void handleSaveTemplate()}
            className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <BookmarkPlus className="size-3.5" />
            <span>{templateSavedNotice ? 'Template salvo!' : 'Salvar template'}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={closeWorkflowModal}
              className="rounded-md border border-border px-3 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!goal.trim() || submitting}
              onClick={() => void handleCreate(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Play className="size-3 fill-current" />
              {submitting ? 'Preparando...' : 'Iniciar Workflow'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
