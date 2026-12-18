import { useEffect } from 'react'
import { useAppStore } from './store/app-store'
import { Sidebar } from './components/sidebar/Sidebar'
import { ChatView } from './components/chat/ChatView'
import { WorkflowView } from './components/workflow/WorkflowView'
import { NewWorkflowModal } from './components/workflow/NewWorkflowModal'

export function App(): React.JSX.Element {
  const init = useAppStore((s) => s.init)
  const applyStreamEvent = useAppStore((s) => s.applyStreamEvent)
  const activeWorkflowId = useAppStore((s) => s.activeWorkflowId)

  useEffect(() => {
    void init()
    const unsubscribe = window.api.onSessionEvent((event) => {
      applyStreamEvent(event)
    })
    return unsubscribe
  }, [init, applyStreamEvent])

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-shell-frame">
      <Sidebar />
      <div className="flex flex-1 overflow-hidden p-1.5 pl-0">
        {activeWorkflowId ? <WorkflowView /> : <ChatView />}
      </div>
      <NewWorkflowModal />
    </div>
  )
}
