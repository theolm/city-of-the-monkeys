import {
  AlertCircle,
  FileDiff,
  FolderPlus,
  GitBranch,
  Layers,
  MessageSquarePlus,
  PanelLeft,
  X
} from 'lucide-react'
import type { HarnessId } from '@shared/types'
import { getProjectAccentColor } from '@/lib/themes'
import { useAppStore } from '@/store/app-store'
import { cn } from '@/lib/cn'
import { getModelLabel } from '@/lib/models'
import { BrandMark } from '@/components/brand/BrandMark'
import { MessageList } from './MessageList'
import { ChatComposer } from './ChatComposer'
import { ChatDropZone } from './composer/ChatDropZone'

export function ChatView(): React.JSX.Element {
  const projects = useAppStore((s) => s.projects)
  const sessions = useAppStore((s) => s.sessions)
  const harnesses = useAppStore((s) => s.harnesses)
  const activeSessionId = useAppStore((s) => s.activeSessionId)
  const messagesBySession = useAppStore((s) => s.messagesBySession)
  const pendingPermissionsBySession = useAppStore((s) => s.pendingPermissionsBySession)
  const errorBanner = useAppStore((s) => s.errorBanner)

  const pickAndAddProject = useAppStore((s) => s.pickAndAddProject)
  const createSession = useAppStore((s) => s.createSession)
  const openWorkflowModal = useAppStore((s) => s.openWorkflowModal)
  const toggleChangesPanel = useAppStore((s) => s.toggleChangesPanel)
  const changesPanelOpen = useAppStore((s) => s.changesPanelOpen)
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed)
  const toggleSidebar = useAppStore((s) => s.toggleSidebar)
  const setPermissionMode = useAppStore((s) => s.setPermissionMode)
  const setSessionModel = useAppStore((s) => s.setSessionModel)
  const sendMessage = useAppStore((s) => s.sendMessage)
  const stopTurn = useAppStore((s) => s.stopTurn)
  const respondPermission = useAppStore((s) => s.respondPermission)
  const clearError = useAppStore((s) => s.clearError)

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? null
  const activeProject = activeSession
    ? projects.find((p) => p.id === activeSession.projectId) ?? null
    : null
  const activeHarness = activeSession
    ? harnesses.find((h) => h.id === activeSession.harnessId)
    : undefined

  if (!activeSession || !activeProject) {
    const firstProject = projects[0]
    const installedHarness: HarnessId =
      harnesses.find((h) => h.installed)?.id ?? 'antigravity'

    return (
      <main className="flex h-full flex-1 flex-col overflow-hidden bg-chat-canvas">
        <div
          className={cn(
            'app-drag-region flex h-12 shrink-0 items-center gap-2 border-b border-border px-5',
            sidebarCollapsed && 'pl-[124px]'
          )}
        >
          {sidebarCollapsed && (
            <>
              <button
                type="button"
                onClick={toggleSidebar}
                title="Show sidebar"
                className="app-no-drag inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <PanelLeft className="size-4" />
              </button>
              <div className="flex items-center gap-2">
                <BrandMark className="size-5" />
                <span className="text-xs font-semibold tracking-tight text-foreground">
                  City of the Monkeys
                </span>
              </div>
            </>
          )}
        </div>
        <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
          <BrandMark className="mb-3.5 size-12 shadow-soft" />
          <h1 className="text-xl font-semibold tracking-tight text-chat-foreground-strong">
            City of the Monkeys
          </h1>
          <p className="mt-2 max-w-md text-xs leading-relaxed text-chat-foreground-faint">
            Open a local repository and choose an installed CLI harness (Antigravity, Claude Code, or Codex) to run native chats and multi-agent workflows.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => void pickAndAddProject()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-medium text-primary-foreground shadow-soft transition-opacity hover:opacity-92"
            >
              <FolderPlus className="size-3.5" />
              Add repository
            </button>
            {firstProject && (
              <>
                <button
                  type="button"
                  onClick={() => openWorkflowModal(firstProject.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-4 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                >
                  <Layers className="size-3.5" />
                  New workflow in {firstProject.name}
                </button>
                <button
                  type="button"
                  onClick={() => void createSession(firstProject.id, installedHarness)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-4 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                >
                  <MessageSquarePlus className="size-3.5" />
                  New chat
                </button>
              </>
            )}
          </div>
        </div>
      </main>
    )
  }

  const messages = messagesBySession[activeSession.id] ?? []
  const pendingPermissions = pendingPermissionsBySession[activeSession.id] ?? []

  return (
    <ChatDropZone
      sessionId={activeSession.id}
      className="relative flex h-full flex-1 flex-col overflow-hidden bg-chat-canvas"
    >
      {/* Unified 48px Header bar */}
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
          <span
            className="size-2 shrink-0 rounded-full"
            style={{ backgroundColor: getProjectAccentColor(activeProject.id) }}
          />
          <span className="truncate text-xs font-semibold text-foreground">
            {activeProject.name}
          </span>
          {activeProject.isGitRepo && activeProject.gitBranch && (
            <span className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 font-mono text-3xs text-muted-foreground">
              <GitBranch className="size-2.5" />
              {activeProject.gitBranch}
            </span>
          )}
          <span className="text-muted-foreground/40">/</span>
          <span className="truncate text-xs text-muted-foreground">{activeSession.title}</span>
        </div>

        <div className="app-no-drag flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={toggleChangesPanel}
            title="Mostrar/ocultar painel de mudanças Git"
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-3xs font-medium transition-colors ${
              changesPanelOpen
                ? 'border-ring bg-accent text-foreground'
                : 'border-border bg-background/60 text-foreground hover:bg-accent'
            }`}
          >
            <FileDiff className="size-3" />
            <span>Diff</span>
          </button>
          <button
            type="button"
            onClick={() => openWorkflowModal(activeProject.id)}
            title="Criar um workflow de etapas neste repositório"
            className="inline-flex items-center gap-1 rounded-md border border-border bg-background/60 px-2 py-0.5 text-3xs font-medium text-foreground transition-colors hover:bg-accent"
          >
            <Layers className="size-3" />
            <span>Novo Workflow</span>
          </button>
          {activeSession.model && (
            <span className="hidden rounded border border-border bg-muted/40 px-1.5 py-0.5 font-mono text-3xs text-muted-foreground sm:inline">
              {getModelLabel(harnesses, activeSession.harnessId, activeSession.model)}
            </span>
          )}
          <span className="rounded-full border border-border bg-secondary px-2 py-0.5 text-3xs font-medium text-secondary-foreground">
            {activeHarness?.label ?? activeSession.harnessId}
          </span>
        </div>
      </header>

      {/* Optional top error banner */}
      {errorBanner && (
        <div className="flex items-center justify-between border-b border-destructive/30 bg-destructive/10 px-4 py-2 text-xs text-destructive">
          <div className="flex items-center gap-2">
            <AlertCircle className="size-3.5 shrink-0" />
            <span>{errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={clearError}
            className="rounded p-0.5 hover:bg-destructive/20"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {/* Transcript */}
      <MessageList
        sessionId={activeSession.id}
        messages={messages}
        pendingPermissions={pendingPermissions}
        isRunning={activeSession.isRunning}
        onRespondPermission={(reqId, optId) => void respondPermission(reqId, optId)}
        onRetry={(prompt) => void sendMessage(activeSession.id, prompt)}
      />

      {/* Composer */}
      <ChatComposer
        sessionId={activeSession.id}
        harness={activeHarness}
        model={activeSession.model}
        permissionMode={activeSession.permissionMode}
        isRunning={activeSession.isRunning}
        onSend={(text) => void sendMessage(activeSession.id, text)}
        onStop={() => void stopTurn(activeSession.id)}
        onTogglePermissionMode={(mode) => void setPermissionMode(activeSession.id, mode)}
        onChangeModel={(nextModel) => void setSessionModel(activeSession.id, nextModel)}
      />
    </ChatDropZone>
  )
}
