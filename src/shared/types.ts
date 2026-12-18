export type HarnessId = 'antigravity' | 'claude' | 'codex'

export type PermissionMode = 'ask' | 'auto'

export type HarnessStatus = {
  id: HarnessId
  label: string
  binaryName: string
  installed: boolean
  executablePath?: string
  version?: string
}

export type Project = {
  id: string
  name: string
  path: string
  isGitRepo: boolean
  gitBranch?: string
  createdAt: number
  updatedAt: number
}

export type ToolCallStatus = 'running' | 'completed' | 'failed'

export type ToolCallRecord = {
  id: string
  title: string
  kind?: string
  status: ToolCallStatus
  input?: string
  output?: string
}

export type ChatMessageRole = 'user' | 'assistant' | 'system'

export type ChatMessage = {
  id: string
  sessionId: string
  role: ChatMessageRole
  content: string
  thinking?: string
  toolCalls?: ToolCallRecord[]
  error?: string
  createdAt: number
  streaming?: boolean
}

export type PermissionOptionKind = 'allow_once' | 'allow_session' | 'deny'

export type PermissionOption = {
  id: string
  label: string
  kind: PermissionOptionKind
}

export type PendingPermissionRequest = {
  requestId: string
  sessionId: string
  title: string
  description?: string
  toolName?: string
  inputPreview?: string
  options: PermissionOption[]
  createdAt: number
}

export type ChatSession = {
  id: string
  projectId: string
  harnessId: HarnessId
  title: string
  permissionMode: PermissionMode
  nativeSessionId?: string
  model?: string
  isRunning: boolean
  createdAt: number
  updatedAt: number
}

export type SessionStreamEvent =
  | { type: 'session.updated'; session: ChatSession }
  | { type: 'message.created'; sessionId: string; message: ChatMessage }
  | { type: 'message.updated'; sessionId: string; message: ChatMessage }
  | { type: 'permission.requested'; request: PendingPermissionRequest }
  | { type: 'permission.resolved'; sessionId: string; requestId: string }

export type AppSnapshot = {
  projects: Project[]
  sessions: ChatSession[]
  harnesses: HarnessStatus[]
}
