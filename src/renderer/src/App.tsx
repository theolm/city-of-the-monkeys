import { KingView } from './components/king/KingView'
import { useEffect } from 'react'
import { useAppStore } from './store/app-store'
import { ReviewsView } from './components/workflow/ReviewsView'
import { Sidebar } from './components/sidebar/Sidebar'
import { ChatView } from './components/chat/ChatView'
import { WorkflowView } from './components/workflow/WorkflowView'
import { NewWorkflowModal } from './components/workflow/NewWorkflowModal'
import { ChangesPanel } from './components/changes/ChangesPanel'
import { CommandPalette } from './components/command/CommandPalette'
import { AgentsView } from './components/agents/AgentsView'
import { McpServersView } from './components/mcp/McpServersView'
import { TemplatesView } from './components/workflow/TemplatesView'
import { SettingsView } from './components/settings/SettingsView'
import { ImageLightbox } from './components/chat/markdown/ImageLightbox'

export function App(): React.JSX.Element {
  const init = useAppStore((s) => s.init)
  const applyStreamEvent = useAppStore((s) => s.applyStreamEvent)
  const syncSystemTheme = useAppStore((s) => s.syncSystemTheme)
  const reviewProject = useAppStore(s => s.projects.find(p => p.id === s.reviewProjectId))
  const modalProject = useAppStore(s => s.workflowModalProjectId)
  const activeView = useAppStore((s) => s.activeView)
  const activeWorkflowId = useAppStore((s) => s.activeWorkflowId)
  const activeSessionId = useAppStore((s) => s.activeSessionId)
  const workflows = useAppStore((s) => s.workflows)
  const sessions = useAppStore((s) => s.sessions)
  const changesPanelOpen = useAppStore((s) => s.changesPanelOpen)
  const changesRefreshToken = useAppStore((s) => s.changesRefreshToken)

  useEffect(() => {
    void init()
    const unsubscribe = window.api.onSessionEvent((event) => {
      applyStreamEvent(event)
    })
    return unsubscribe
  }, [init, applyStreamEvent])

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (): void => syncSystemTheme()
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [syncSystemTheme])

  const activeProjectId = activeWorkflowId
    ? workflows.find((w) => w.id === activeWorkflowId)?.projectId ?? null
    : activeSessionId
      ? sessions.find((s) => s.id === activeSessionId)?.projectId ?? null
      : null

  const renderMain = (): React.JSX.Element => {
    if (activeView === 'king') return <KingView />
    if (activeView === 'reviews' && reviewProject) return <ReviewsView key={reviewProject.id} project={reviewProject} />
    if (activeView === 'agents') return <AgentsView />
    if (activeView === 'mcps') return <McpServersView />
    if (activeView === 'templates') return <TemplatesView />
    if (activeView === 'settings') return <SettingsView />
    return activeWorkflowId ? <WorkflowView /> : <ChatView />
  }

  return (
    <div className="relative flex h-screen w-screen overflow-hidden bg-transparent">
      <Sidebar />
      <div className="relative flex min-w-0 flex-1 overflow-hidden bg-background">
        {renderMain()}
        {activeView === 'workspace' && changesPanelOpen && activeProjectId && (
          <ChangesPanel
            projectId={activeProjectId}
            workflowId={activeWorkflowId ?? undefined}
            refreshToken={changesRefreshToken}
          />
        )}
      </div>
      {modalProject && <NewWorkflowModal key={modalProject} />}
      <CommandPalette />
      <ImageLightbox />
    </div>
  )
}
