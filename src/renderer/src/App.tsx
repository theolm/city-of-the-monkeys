import { useEffect } from 'react'
import { useAppStore } from './store/app-store'
import { Sidebar } from './components/sidebar/Sidebar'
import { ChatView } from './components/chat/ChatView'
import { WorkflowView } from './components/workflow/WorkflowView'
import { NewWorkflowModal } from './components/workflow/NewWorkflowModal'
import { ChangesPanel } from './components/changes/ChangesPanel'
import { CommandPalette } from './components/command/CommandPalette'
import { AgentsView } from './components/agents/AgentsView'
import { McpServersView } from './components/mcp/McpServersView'
import { TemplatesView } from './components/workflow/TemplatesView'

export function App(): React.JSX.Element {
  const init = useAppStore((s) => s.init)
  const applyStreamEvent = useAppStore((s) => s.applyStreamEvent)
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

  const activeProjectId = activeWorkflowId
    ? workflows.find((w) => w.id === activeWorkflowId)?.projectId ?? null
    : activeSessionId
      ? sessions.find((s) => s.id === activeSessionId)?.projectId ?? null
      : null

  const renderMain = (): React.JSX.Element => {
    if (activeView === 'agents') return <AgentsView />
    if (activeView === 'mcps') return <McpServersView />
    if (activeView === 'templates') return <TemplatesView />
    return activeWorkflowId ? <WorkflowView /> : <ChatView />
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-shell-frame">
      <Sidebar />
      <div className="flex flex-1 gap-1.5 overflow-hidden p-1.5 pl-0">
        {renderMain()}
        {activeView === 'workspace' && changesPanelOpen && activeProjectId && (
          <ChangesPanel
            projectId={activeProjectId}
            workflowId={activeWorkflowId ?? undefined}
            refreshToken={changesRefreshToken}
          />
        )}
      </div>
      <NewWorkflowModal />
      <CommandPalette />
    </div>
  )
}
