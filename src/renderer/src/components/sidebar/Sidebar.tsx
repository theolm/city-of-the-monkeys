import { useState } from 'react'
import {
  Bot,
  Crown,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FolderOpen,
  FolderPlus,
  GitBranch,
  Layers,
  LayoutTemplate,
  Loader2,
  MessageSquare,
  Moon,
  PanelLeftClose,
  Plus,
  RefreshCw,
  Search,
  Server,
  GitPullRequest,
  Settings,
  Sun,
  Trash2,
  XCircle
} from 'lucide-react'
import type { HarnessId } from '@shared/types'
import { getProjectAccentColor } from '@/lib/themes'
import { pendingReviews } from '../workflow/ReviewsView'
import { useAppStore } from '@/store/app-store'
import { cn } from '@/lib/cn'
import { BrandMark } from '@/components/brand/BrandMark'

const HARNESS_SHORT_LABEL: Record<HarnessId, string> = {
  antigravity: 'Agy',
  claude: 'Claude',
  codex: 'Codex'
}

export function Sidebar(): React.JSX.Element {
  const openReviews = useAppStore(s => s.openReviews)
  const reviewProjectId = useAppStore(s => s.reviewProjectId)
  const projects = useAppStore((s) => s.projects)
  const sessions = useAppStore((s) => s.sessions)
  const workflows = useAppStore((s) => s.workflows)
  const harnesses = useAppStore((s) => s.harnesses)
  const activeSessionId = useAppStore((s) => s.activeSessionId)
  const activeWorkflowId = useAppStore((s) => s.activeWorkflowId)
  const activeView = useAppStore((s) => s.activeView)
  const agents = useAppStore((s) => s.agents)
  const mcpServers = useAppStore((s) => s.mcpServers)
  const workflowTemplates = useAppStore((s) => s.workflowTemplates)
  const theme = useAppStore((s) => s.theme)
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed)

  const setActiveView = useAppStore((s) => s.setActiveView)
  const toggleSidebar = useAppStore((s) => s.toggleSidebar)

  const pickAndAddProject = useAppStore((s) => s.pickAndAddProject)
  const removeProject = useAppStore((s) => s.removeProject)
  const createSession = useAppStore((s) => s.createSession)
  const selectSession = useAppStore((s) => s.selectSession)
  const deleteSession = useAppStore((s) => s.deleteSession)
  const openWorkflowModal = useAppStore((s) => s.openWorkflowModal)
  const selectWorkflow = useAppStore((s) => s.selectWorkflow)
  const deleteWorkflow = useAppStore((s) => s.deleteWorkflow)
  const refreshHarnesses = useAppStore((s) => s.refreshHarnesses)
  const toggleTheme = useAppStore((s) => s.toggleTheme)

  const [collapsedProjects, setCollapsedProjects] = useState<Record<string, boolean>>({})
  const [pickerProjectId, setPickerProjectId] = useState<string | null>(null)
  const [refreshingHarnesses, setRefreshingHarnesses] = useState(false)

  const defaultHarness: HarnessId =
    harnesses.find((h) => h.installed)?.id ?? 'antigravity'

  const toggleProject = (projectId: string): void => {
    setCollapsedProjects((prev) => ({ ...prev, [projectId]: !prev[projectId] }))
  }

  const handleNewChat = async (projectId: string, harnessId: HarnessId): Promise<void> => {
    setPickerProjectId(null)
    setCollapsedProjects((prev) => ({ ...prev, [projectId]: false }))
    await createSession(projectId, harnessId)
  }

  const handleRefreshHarnesses = async (): Promise<void> => {
    setRefreshingHarnesses(true)
    try {
      await refreshHarnesses()
    } finally {
      setRefreshingHarnesses(false)
    }
  }

  if (sidebarCollapsed) {
    return <></>
  }

  return (
    <aside className="flex h-full w-[244px] shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground select-none">
      {/* Unified 48px macOS titlebar drag area (traffic lights + collapse button) */}
      <div className="app-drag-region flex h-12 shrink-0 items-center justify-end px-3">
        <button
          type="button"
          onClick={toggleSidebar}
          title="Hide sidebar"
          className="app-no-drag inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <PanelLeftClose className="size-4" />
        </button>
      </div>

      {/* Discreet app brand lockup */}
      <div className="flex items-center gap-2 px-3 pb-2.5">
        <BrandMark className="size-5" />
        <span className="truncate text-xs font-semibold tracking-tight text-foreground">
          City of the Monkeys
        </span>
      </div>

      {/* Filled Search field (Yogurt-style) */}
      <div className="px-3 pb-3">
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event('cotm:open-command-palette'))}
          title="Search & commands (⌘K)"
          className="app-no-drag flex h-8 w-full items-center justify-between rounded-lg border border-sidebar-field-border bg-sidebar-field px-2.5 text-xs text-muted-foreground transition-colors hover:border-input hover:text-foreground"
        >
          <span className="inline-flex items-center gap-2">
            <Search className="size-3.5" />
            <span>Search</span>
          </span>
          <span className="font-mono text-3xs opacity-70">⌘K</span>
        </button>
      </div>

      <button onClick={() => setActiveView('king')}
        className={cn('mx-3 mb-2 flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold hover:bg-sidebar-accent',
          activeView === 'king' && 'bg-sidebar-accent text-foreground')}>
        <Crown className="size-4 text-primary" /> King of the Monkeys
      </button>

      {/* Prominent New Workflow CTA when at least one project exists */}
      {projects.length > 0 && (
        <div className="px-3 pb-3">
          <button
            type="button"
            onClick={() => openWorkflowModal(projects[0].id)}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground shadow-soft transition-opacity hover:opacity-92"
          >
            <Layers className="size-3.5" />
            <span>New Workflow</span>
          </button>
        </div>
      )}

      {/* Section header + Add repository button */}
      <div className="flex items-center justify-between px-3.5 pb-1.5">
        <span className="text-2xs font-medium text-muted-foreground">
          Your repositories
        </span>
        <button
          type="button"
          onClick={() => void pickAndAddProject()}
          title="Add local repository"
          className="app-no-drag inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-2xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <FolderPlus className="size-3.5" />
          <span>Add</span>
        </button>
      </div>

      {/* Projects, workflows & sessions list */}
      <div className="scrollbar-sleek flex-1 overflow-y-auto px-2 pb-3">
        {projects.length === 0 ? (
          <div className="mx-1 mt-4 rounded-lg border border-dashed border-border p-4 text-center">
            <FolderOpen className="mx-auto mb-2 size-5 text-muted-foreground" />
            <p className="text-xs font-medium text-foreground">Nenhum repositório</p>
            <p className="mt-1 text-2xs text-muted-foreground">
              Adicione uma pasta local para iniciar chats ou workflows multi-agente.
            </p>
            <button
              type="button"
              onClick={() => void pickAndAddProject()}
              className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
            >
              <FolderPlus className="size-3.5" />
              Adicionar repositório
            </button>
          </div>
        ) : (
          <div className="space-y-1.5">
            {projects.map((project) => {
              const projectWorkflows = workflows.filter((w) => w.projectId === project.id && !w.review)
              const pending = pendingReviews(project, workflows).length
              const projectSessions = sessions.filter(
                (s) => s.projectId === project.id && !s.workflowId
              )
              const isCollapsed = collapsedProjects[project.id] ?? false
              const isPickerOpen = pickerProjectId === project.id

              return (
                <div key={project.id} className="relative">
                  {/* Project row */}
                  <div className="group flex items-center gap-1 rounded-md px-1.5 py-1 hover:bg-sidebar-accent/70">
                    <button
                      type="button"
                      onClick={() => toggleProject(project.id)}
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                    >
                      {isCollapsed ? (
                        <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
                      ) : (
                        <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
                      )}
                      {project.isGitRepo ? (
                        <span
                          className="size-2 shrink-0 rounded-full"
                          style={{ backgroundColor: getProjectAccentColor(project.id) }}
                        />
                      ) : (
                        <FolderOpen className="size-3.5 shrink-0 text-muted-foreground" />
                      )}
                      <span className="truncate text-xs font-medium text-foreground">
                        {project.name}
                      </span>
                    </button>

                    <div className="flex shrink-0 items-center gap-0.5 opacity-60 transition-opacity group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={() => openWorkflowModal(project.id)}
                        title="Novo workflow de etapas"
                        className="rounded p-1 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
                      >
                        <Layers className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPickerProjectId(isPickerOpen ? null : project.id)
                        }
                        title="Novo chat neste repositório"
                        className="rounded p-1 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
                      >
                        <Plus className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void removeProject(project.id)}
                        title="Remover repositório"
                        className="rounded p-1 text-muted-foreground hover:bg-sidebar-accent hover:text-destructive"
                      >
                        <Trash2 className="size-3" />
                      </button>
                    </div>
                  </div>

                  {/* Subtle git branch line */}
                  {project.isGitRepo && project.gitBranch && (
                    <div className="flex items-center gap-1 pl-7 pr-2 pb-0.5 text-3xs text-muted-foreground">
                      <GitBranch className="size-2.5 shrink-0" />
                      <span className="truncate">{project.gitBranch}</span>
                    </div>
                  )}

                  {/* Inline harness picker popover when clicking + */}
                  {isPickerOpen && (
                    <div className="mx-2 my-1 rounded-lg border border-border bg-popover p-1.5 shadow-md">
                      <div className="px-1.5 pb-1 text-3xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Escolher harness
                      </div>
                      <div className="space-y-0.5">
                        {harnesses.map((h) => (
                          <button
                            key={h.id}
                            type="button"
                            onClick={() => void handleNewChat(project.id, h.id)}
                            className="flex w-full items-center justify-between rounded-md px-2 py-1 text-left text-xs hover:bg-accent"
                          >
                            <span className="font-medium text-popover-foreground">
                              {h.label}
                            </span>
                            <span
                              className={cn(
                                'size-1.5 rounded-full',
                                h.installed ? 'bg-status-success' : 'bg-muted-foreground/40'
                              )}
                              title={h.installed ? `Instalado (${h.executablePath})` : 'Não encontrado no PATH'}
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Workflows & Sessions under project */}
                  {!isCollapsed && (
                    <div className="mt-0.5 space-y-0.5 pl-4">
                      {project.isGitRepo && (
                        <button onClick={() => openReviews(project.id)}
                          className={cn('flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-sidebar-accent',
                            activeView === 'reviews' && reviewProjectId === project.id && 'bg-sidebar-accent text-foreground')}>
                          <GitPullRequest className="size-3" /> Review requests
                          {pending > 0 && <span className="ml-auto font-medium text-primary">{pending}</span>}
                          {project.reviewError && <span title={project.reviewError} className="text-destructive">!</span>}
                        </button>
                      )}
                      {/* Workflows */}
                      {projectWorkflows.map((wf) => {
                        const isActive = activeView === 'workspace' && wf.id === activeWorkflowId
                        const completedCount = wf.stages.filter(
                          (s) => s.status === 'completed'
                        ).length
                        return (
                          <div
                            key={wf.id}
                            onClick={() => void selectWorkflow(wf.id)}
                            className={cn(
                              'group/wf flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1.5 text-xs transition-colors',
                              isActive
                                ? 'bg-sidebar-accent font-medium text-foreground'
                                : 'text-muted-foreground hover:bg-sidebar-accent/50 hover:text-foreground'
                            )}
                          >
                            {wf.status === 'running' ? (
                              <Loader2 className="size-3 shrink-0 animate-spin text-agent-working" />
                            ) : wf.status === 'waiting_approval' ? (
                              <Clock className="size-3 shrink-0 text-agent-question" />
                            ) : wf.status === 'completed' ? (
                              <CheckCircle2 className="size-3 shrink-0 text-status-success" />
                            ) : wf.status === 'failed' ? (
                              <XCircle className="size-3 shrink-0 text-destructive" />
                            ) : (
                              <Layers className="size-3 shrink-0 opacity-75" />
                            )}
                            <span className="min-w-0 flex-1 truncate">{wf.title}</span>
                            <span className="shrink-0 rounded border border-border bg-background/40 px-1 py-0.25 font-mono text-3xs text-muted-foreground">
                              {completedCount}/{wf.stages.length}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                void deleteWorkflow(wf.id)
                              }}
                              title="Excluir workflow"
                              className="hidden rounded p-0.5 text-muted-foreground hover:text-destructive group-hover/wf:inline-flex"
                            >
                              <Trash2 className="size-3" />
                            </button>
                          </div>
                        )
                      })}

                      {/* Standalone chats */}
                      {projectSessions.map((session) => {
                        const isActive = activeView === 'workspace' && session.id === activeSessionId
                        return (
                          <div
                            key={session.id}
                            onClick={() => void selectSession(session.id)}
                            className={cn(
                              'group/session flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1.5 text-xs transition-colors',
                              isActive
                                ? 'bg-sidebar-accent font-medium text-foreground'
                                : 'text-muted-foreground hover:bg-sidebar-accent/50 hover:text-foreground'
                            )}
                          >
                            {session.isRunning ? (
                              <Loader2 className="size-3 shrink-0 animate-spin text-agent-working" />
                            ) : (
                              <MessageSquare className="size-3 shrink-0 opacity-70" />
                            )}
                            <span className="min-w-0 flex-1 truncate">{session.title}</span>
                            <span className="shrink-0 rounded border border-border bg-background/40 px-1 py-0.25 font-mono text-3xs text-muted-foreground">
                              {HARNESS_SHORT_LABEL[session.harnessId]}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                void deleteSession(session.id)
                              }}
                              title="Excluir chat"
                              className="hidden rounded p-0.5 text-muted-foreground hover:text-destructive group-hover/session:inline-flex"
                            >
                              <Trash2 className="size-3" />
                            </button>
                          </div>
                        )
                      })}

                      {/* Quick actions if empty */}
                      {projectWorkflows.length === 0 && projectSessions.length === 0 && (
                        <div className="space-y-0.5">
                          <button
                            type="button"
                            onClick={() => openWorkflowModal(project.id)}
                            className="flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-2xs text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground"
                          >
                            <Layers className="size-3" />
                            <span>Novo workflow de etapas</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleNewChat(project.id, defaultHarness)}
                            className="flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-2xs text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground"
                          >
                            <Plus className="size-3" />
                            <span>Novo chat ({HARNESS_SHORT_LABEL[defaultHarness]})</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Fixed Library navigation (Agents, MCP Servers, Templates) */}
      <div className="border-t border-sidebar-border px-2 py-2">
        <div className="px-1.5 pb-1 text-3xs font-semibold uppercase tracking-wider text-muted-foreground">
          Library
        </div>
        <div className="space-y-0.5">
          <button
            type="button"
            onClick={() => setActiveView('agents')}
            className={cn(
              'flex w-full items-center justify-between rounded-md px-2 py-1.5 text-xs transition-colors',
              activeView === 'agents'
                ? 'bg-sidebar-accent font-medium text-foreground'
                : 'text-muted-foreground hover:bg-sidebar-accent/50 hover:text-foreground'
            )}
          >
            <span className="inline-flex items-center gap-2">
              <Bot className="size-3.5" />
              <span>Agents</span>
            </span>
            <span className="font-mono text-3xs text-muted-foreground">{agents.length}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('mcps')}
            className={cn(
              'flex w-full items-center justify-between rounded-md px-2 py-1.5 text-xs transition-colors',
              activeView === 'mcps'
                ? 'bg-sidebar-accent font-medium text-foreground'
                : 'text-muted-foreground hover:bg-sidebar-accent/50 hover:text-foreground'
            )}
          >
            <span className="inline-flex items-center gap-2">
              <Server className="size-3.5" />
              <span>MCP Servers</span>
            </span>
            <span className="font-mono text-3xs text-muted-foreground">{mcpServers.length}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('templates')}
            className={cn(
              'flex w-full items-center justify-between rounded-md px-2 py-1.5 text-xs transition-colors',
              activeView === 'templates'
                ? 'bg-sidebar-accent font-medium text-foreground'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground'
            )}
          >
            <span className="inline-flex items-center gap-2">
              <LayoutTemplate className="size-3.5" />
              <span>Templates</span>
            </span>
            <span className="font-mono text-3xs text-muted-foreground">
              {workflowTemplates.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('settings')}
            className={cn(
              'flex w-full items-center justify-between rounded-md px-2 py-1.5 text-xs transition-colors',
              activeView === 'settings'
                ? 'bg-sidebar-accent font-medium text-foreground'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground'
            )}
          >
            <span className="inline-flex items-center gap-2">
              <Settings className="size-3.5" />
              <span>Settings</span>
            </span>
          </button>
        </div>
      </div>

      {/* Bottom harness status & quick theme toggle */}
      <div className="border-t border-sidebar-border px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {harnesses.map((h) => (
              <div
                key={h.id}
                title={
                  h.installed
                    ? `${h.label}: ${h.executablePath}${h.version ? ` (${h.version})` : ''}`
                    : `${h.label}: binary "${h.binaryName}" not found in PATH`
                }
                className="inline-flex items-center gap-1 text-2xs text-muted-foreground"
              >
                <span
                  className={cn(
                    'size-1.5 rounded-full',
                    h.installed ? 'bg-status-success' : 'bg-muted-foreground/35'
                  )}
                />
                <span>{HARNESS_SHORT_LABEL[h.id]}</span>
              </div>
            ))}
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={() => void handleRefreshHarnesses()}
              title="Rescan installed CLIs"
              className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <RefreshCw className={cn('size-3', refreshingHarnesses && 'animate-spin')} />
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Switch to Light mode' : 'Switch to Dark mode'}
              className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              {theme === 'dark' ? <Sun className="size-3" /> : <Moon className="size-3" />}
            </button>
          </div>
        </div>
      </div>
    </aside>
  )
}
