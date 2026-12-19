import { useEffect, useState } from 'react'
import {
  Bot,
  Check,
  Copy,
  PanelLeft,
  Plus,
  RefreshCw,
  Save,
  Server,
  Sparkles,
  Trash2
} from 'lucide-react'
import type { AgentProfile, HarnessId, PermissionMode } from '@shared/types'
import { useAppStore } from '@/store/app-store'
import { cn } from '@/lib/cn'
import { getHarnessModels, getModelLabel } from '@/lib/models'

const HARNESS_LABELS: Record<HarnessId, string> = {
  antigravity: 'Antigravity',
  claude: 'Claude Code',
  codex: 'Codex'
}

function createEmptyAgent(defaultHarness: HarnessId): AgentProfile {
  return {
    id: '',
    name: '',
    description: '',
    harnessId: defaultHarness,
    model: '',
    permissionMode: 'ask',
    systemPrompt: '',
    skillIds: [],
    mcpServerIds: [],
    builtIn: false,
    createdAt: 0,
    updatedAt: 0
  }
}

export function AgentsView(): React.JSX.Element {
  const agents = useAppStore((s) => s.agents)
  const harnesses = useAppStore((s) => s.harnesses)
  const skills = useAppStore((s) => s.skills)
  const mcpServers = useAppStore((s) => s.mcpServers)
  const saveAgent = useAppStore((s) => s.saveAgent)
  const deleteAgent = useAppStore((s) => s.deleteAgent)
  const refreshSkills = useAppStore((s) => s.refreshSkills)
  const setActiveView = useAppStore((s) => s.setActiveView)
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed)
  const toggleSidebar = useAppStore((s) => s.toggleSidebar)

  const defaultHarness: HarnessId = harnesses.find((h) => h.installed)?.id ?? 'antigravity'

  const [selectedId, setSelectedId] = useState<string | null>(agents[0]?.id ?? null)
  const [draft, setDraft] = useState<AgentProfile>(() =>
    agents[0] ? { ...agents[0] } : createEmptyAgent(defaultHarness)
  )
  const [savedNotice, setSavedNotice] = useState(false)
  const [refreshingSkills, setRefreshingSkills] = useState(false)

  useEffect(() => {
    if (!selectedId) return
    const found = agents.find((a) => a.id === selectedId)
    if (found) {
      setDraft({ ...found, model: found.model ?? '' })
    }
  }, [selectedId, agents])

  const handleSelect = (agent: AgentProfile): void => {
    setSelectedId(agent.id)
    setDraft({ ...agent, model: agent.model ?? '' })
    setSavedNotice(false)
  }

  const handleNew = (): void => {
    setSelectedId(null)
    setDraft(createEmptyAgent(defaultHarness))
    setSavedNotice(false)
  }

  const handleDuplicate = (): void => {
    setSelectedId(null)
    setDraft({
      ...draft,
      id: '',
      name: draft.name ? `${draft.name} Copy` : 'New Agent',
      builtIn: false,
      createdAt: 0,
      updatedAt: 0
    })
    setSavedNotice(false)
  }

  const handleSave = async (): Promise<void> => {
    if (!draft.name.trim()) return
    const saved = await saveAgent({
      ...draft,
      name: draft.name.trim(),
      description: draft.description.trim(),
      model: draft.model?.trim() || undefined,
      systemPrompt: draft.systemPrompt.trim()
    })
    setSelectedId(saved.id)
    setDraft({ ...saved, model: saved.model ?? '' })
    setSavedNotice(true)
    setTimeout(() => setSavedNotice(false), 2000)
  }

  const handleDelete = async (): Promise<void> => {
    if (!draft.id) return
    await deleteAgent(draft.id)
    const remaining = agents.filter((a) => a.id !== draft.id)
    if (remaining[0]) {
      handleSelect(remaining[0])
    } else {
      handleNew()
    }
  }

  const toggleSkill = (skillId: string): void => {
    setDraft((prev) => ({
      ...prev,
      skillIds: prev.skillIds.includes(skillId)
        ? prev.skillIds.filter((id) => id !== skillId)
        : [...prev.skillIds, skillId]
    }))
  }

  const toggleMcp = (serverId: string): void => {
    setDraft((prev) => ({
      ...prev,
      mcpServerIds: prev.mcpServerIds.includes(serverId)
        ? prev.mcpServerIds.filter((id) => id !== serverId)
        : [...prev.mcpServerIds, serverId]
    }))
  }

  const handleRefreshSkills = async (): Promise<void> => {
    setRefreshingSkills(true)
    try {
      await refreshSkills()
    } finally {
      setRefreshingSkills(false)
    }
  }

  return (
    <main className="flex h-full flex-1 flex-col overflow-hidden bg-background">
      {/* Header */}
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
          <Bot className="size-3.5 text-muted-foreground" />
          <span className="text-xs font-semibold text-foreground">Agents</span>
          <span className="rounded-full border border-border bg-card px-1.5 py-0.25 font-mono text-3xs text-muted-foreground">
            {agents.length}
          </span>
        </div>
        <button
          type="button"
          onClick={handleNew}
          className="app-no-drag inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
        >
          <Plus className="size-3.5" />
          <span>New Agent</span>
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Left list */}
        <div className="scrollbar-sleek w-60 shrink-0 overflow-y-auto border-r border-border bg-card/40 p-2">
          <div className="space-y-1">
            {agents.map((agent) => {
              const isSelected = agent.id === selectedId
              return (
                <button
                  key={agent.id}
                  type="button"
                  onClick={() => handleSelect(agent)}
                  className={cn(
                    'flex w-full flex-col rounded-lg border px-2.5 py-2 text-left transition-colors',
                    isSelected
                      ? 'border-ring bg-accent text-foreground'
                      : 'border-transparent text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                  )}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="truncate text-xs font-medium text-foreground">
                      {agent.name}
                    </span>
                    <span className="shrink-0 rounded border border-border bg-background/50 px-1 font-mono text-3xs text-muted-foreground">
                      {HARNESS_LABELS[agent.harnessId]}
                    </span>
                  </div>
                  {agent.description && (
                    <span className="mt-0.5 line-clamp-2 text-3xs text-muted-foreground">
                      {agent.description}
                    </span>
                  )}
                  <div className="mt-1.5 flex flex-wrap gap-1 font-mono text-3xs text-muted-foreground/80">
                    {agent.model && (
                      <span>{getModelLabel(harnesses, agent.harnessId, agent.model)}</span>
                    )}
                    {agent.skillIds.length > 0 && <span>· {agent.skillIds.length} skills</span>}
                    {agent.mcpServerIds.length > 0 && (
                      <span>· {agent.mcpServerIds.length} MCP</span>
                    )}
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        {/* Right editor */}
        <div className="scrollbar-sleek flex-1 overflow-y-auto px-6 py-5">
          <div className="mx-auto max-w-2xl space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  {draft.id ? `Edit Agent: ${draft.name || 'Untitled'}` : 'Create New Agent'}
                </h2>
                <p className="text-2xs text-muted-foreground">
                  Configure reusable agent personas to assign across workflow templates and stages.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {draft.id && (
                  <>
                    <button
                      type="button"
                      onClick={handleDuplicate}
                      title="Duplicate agent"
                      className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
                    >
                      <Copy className="size-3" />
                      <span>Duplicate</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete()}
                      title="Delete agent"
                      className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-muted-foreground hover:border-destructive/40 hover:text-destructive"
                    >
                      <Trash2 className="size-3" />
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Identity */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">Name</label>
                <input
                  type="text"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder="e.g. QA, Architect, Security Reviewer"
                  className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">
                  Short Description
                </label>
                <input
                  type="text"
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  placeholder="What this agent specializes in..."
                  className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
                />
              </div>
            </div>

            {/* Harness, Model, Permission */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">Harness</label>
                <select
                  value={draft.harnessId}
                  onChange={(e) => {
                    const nextHarnessId = e.target.value as HarnessId
                    const nextModels = getHarnessModels(harnesses, nextHarnessId)
                    const keepModel = nextModels.some((m) => m.id === draft.model)
                    setDraft({
                      ...draft,
                      harnessId: nextHarnessId,
                      model: keepModel ? draft.model : ''
                    })
                  }}
                  className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs text-foreground focus:border-ring focus:outline-none"
                >
                  {harnesses.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.label} {h.installed ? '●' : '(not installed)'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">
                  Model
                </label>
                {(() => {
                  const availableModels = getHarnessModels(harnesses, draft.harnessId)
                  const currentModel = draft.model ?? ''
                  const isCustomSaved =
                    Boolean(currentModel) && !availableModels.some((m) => m.id === currentModel)
                  return (
                    <select
                      value={currentModel}
                      onChange={(e) => setDraft({ ...draft, model: e.target.value })}
                      className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs text-foreground focus:border-ring focus:outline-none"
                    >
                      <option value="">CLI default</option>
                      {isCustomSaved && (
                        <option value={currentModel}>{currentModel} (saved)</option>
                      )}
                      {availableModels.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  )
                })()}
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">
                  Tool Permissions
                </label>
                <select
                  value={draft.permissionMode}
                  onChange={(e) =>
                    setDraft({ ...draft, permissionMode: e.target.value as PermissionMode })
                  }
                  className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs text-foreground focus:border-ring focus:outline-none"
                >
                  <option value="ask">Ask before tools</option>
                  <option value="auto">Auto-approve</option>
                </select>
              </div>
            </div>

            {/* System Prompt */}
            <div>
              <label className="mb-1 block text-xs font-medium text-foreground">
                System Prompt
              </label>
              <textarea
                rows={6}
                value={draft.systemPrompt}
                onChange={(e) => setDraft({ ...draft, systemPrompt: e.target.value })}
                placeholder="Define the agent's role, constraints, style, and verification rules..."
                className="scrollbar-sleek w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-xs leading-relaxed text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
              />
            </div>

            {/* Skills */}
            <div className="rounded-xl border border-border bg-card/50 p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="size-3.5 text-muted-foreground" />
                  <span className="text-xs font-semibold text-foreground">
                    Skills ({draft.skillIds.length} selected)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRefreshSkills()}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-2xs text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  <RefreshCw className={cn('size-3', refreshingSkills && 'animate-spin')} />
                  <span>Rescan</span>
                </button>
              </div>

              {skills.length === 0 ? (
                <p className="text-2xs text-muted-foreground">
                  No local <code className="font-mono">SKILL.md</code> files found in{' '}
                  <code className="font-mono">~/.agents/skills</code> or{' '}
                  <code className="font-mono">~/.claude/skills</code>.
                </p>
              ) : (
                <div className="scrollbar-sleek max-h-44 space-y-1 overflow-y-auto pr-1">
                  {skills.map((skill) => {
                    const checked = draft.skillIds.includes(skill.id)
                    return (
                      <label
                        key={skill.id}
                        className={cn(
                          'flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-1.5 transition-colors',
                          checked
                            ? 'border-ring bg-accent/50'
                            : 'border-transparent hover:bg-accent/30'
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSkill(skill.id)}
                          className="mt-0.5 rounded border-input"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-medium text-foreground">
                              {skill.name}
                            </span>
                            <span className="rounded border border-border px-1 font-mono text-3xs text-muted-foreground">
                              {skill.source}
                            </span>
                          </div>
                          {skill.description && (
                            <p className="line-clamp-2 text-3xs text-muted-foreground">
                              {skill.description}
                            </p>
                          )}
                        </div>
                      </label>
                    )
                  })}
                </div>
              )}
            </div>

            {/* MCP Servers */}
            <div className="rounded-xl border border-border bg-card/50 p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Server className="size-3.5 text-muted-foreground" />
                  <span className="text-xs font-semibold text-foreground">
                    MCP Servers ({draft.mcpServerIds.length} selected)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveView('mcps')}
                  className="text-2xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
                >
                  Manage / Import MCP Servers
                </button>
              </div>

              {/* Strict MCP isolation toggle */}
              <div className="mb-3 rounded-lg border border-border bg-background/50 px-2.5 py-2">
                <label className="flex cursor-pointer items-start gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(draft.strictMcp)}
                    onChange={(e) => setDraft({ ...draft, strictMcp: e.target.checked })}
                    className="mt-0.5 rounded border-input"
                  />
                  <div>
                    <div className="text-xs font-medium text-foreground">
                      Strict MCP Isolation (disable harness default MCPs)
                    </div>
                    <p className="text-3xs text-muted-foreground">
                      Turns off global MCP servers configured in {HARNESS_LABELS[draft.harnessId]} for this agent&apos;s sessions. Only the MCP servers checked below will be available.
                    </p>
                  </div>
                </label>
              </div>

              {mcpServers.length === 0 ? (
                <p className="text-2xs text-muted-foreground">
                  No MCP servers in library yet. Open &quot;Manage / Import MCP Servers&quot; to add new servers or import existing ones from your local CLIs.
                </p>
              ) : (
                <div className="space-y-1">
                  {mcpServers.map((srv) => {
                    const checked = draft.mcpServerIds.includes(srv.id)
                    return (
                      <label
                        key={srv.id}
                        className={cn(
                          'flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 transition-colors',
                          checked
                            ? 'border-ring bg-accent/50'
                            : 'border-transparent hover:bg-accent/30'
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleMcp(srv.id)}
                            className="rounded border-input"
                          />
                          <span className="truncate text-xs font-medium text-foreground">
                            {srv.name}
                          </span>
                          <span className="rounded border border-border px-1 font-mono text-3xs text-muted-foreground">
                            {srv.transport}
                          </span>
                        </div>
                        <span className="truncate font-mono text-3xs text-muted-foreground">
                          {srv.transport === 'http' ? srv.url : srv.command}
                        </span>
                      </label>
                    )
                  })}
                </div>
              )}

              {draft.strictMcp && draft.mcpServerIds.length === 0 && (
                <p className="mt-2 text-3xs text-agent-question">
                  Strict mode is active with 0 servers selected — this agent will run with no MCP tools.
                </p>
              )}
            </div>

            {/* Save bar */}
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
                <span>Save Agent</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </main>
  )
}
