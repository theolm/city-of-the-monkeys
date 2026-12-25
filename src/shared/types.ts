export type HarnessId = 'antigravity' | 'claude' | 'codex'

export type PermissionMode = 'ask' | 'auto'

export type HarnessModelOption = {
  id: string
  label: string
}

export type HarnessStatus = {
  id: HarnessId
  label: string
  binaryName: string
  installed: boolean
  executablePath?: string
  version?: string
  models?: HarnessModelOption[]
}

export type Project = {
  reviewSettings?: import('./reviews').ReviewSettings
  reviewRequests?: import('./reviews').ReviewRequest[]
  reviewError?: string
  reviewedAt?: number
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

export type Usage = {
  inputTokens?: number
  outputTokens?: number
  cachedTokens?: number
  cacheWriteTokens?: number
  costUsd?: number
}

export type ChatMessage = {
  contextTokens?: number
  sessionCostUsd?: number
  attachmentPaths?: string[]
  usage?: Usage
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

/** A Markdown file link (`file://`, absolute, or session-relative path) resolved on disk. */
export type ResolvedFileLink = {
  absPath: string
  /** Path relative to the session working directory when the file lives inside it. */
  relativePath?: string
  exists: boolean
  isDirectory: boolean
  isImage: boolean
  size?: number
  lineStart?: number
  lineEnd?: number
}

export type FilePeekKind = 'image' | 'text' | 'directory' | 'binary' | 'missing'

export type FilePeek = ResolvedFileLink & {
  kind: FilePeekKind
  imageDataUrl?: string
  lines?: { number: number; text: string }[]
  entries?: string[]
  truncated?: boolean
}

export type LoadedChatImage = {
  dataUrl: string
  /** Absolute local path when the image came from disk. */
  absPath?: string
}

export type OpenFileLinkResult = {
  /** True when the file was revealed in Finder instead of opened (e.g. executables). */
  revealed: boolean
}

export type ComposerAttachment = {
  id: string
  name: string
  absPath: string
  relativePath?: string
  isImage: boolean
  mimeType?: string
  size?: number
  previewDataUrl?: string
}

export type QueuedMessage = {
  id: string
  text: string
  attachments: ComposerAttachment[]
  createdAt: number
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

export type McpServerTransport = 'stdio' | 'http'

export type McpServerConfig = {
  id: string
  name: string
  transport: McpServerTransport
  command?: string
  args?: string[]
  env?: Record<string, string>
  url?: string
  headers?: Record<string, string>
  enabled: boolean
}

export type McpServerSource = 'antigravity' | 'claude' | 'codex' | 'project'

export type DiscoveredMcpServer = Omit<McpServerConfig, 'id' | 'enabled'> & {
  source: McpServerSource
  configPath: string
}

export type SkillSummary = {
  id: string
  name: string
  description: string
  filePath: string
  source: 'user' | 'project'
}

export type AgentProfile = {
  id: string
  name: string
  description: string
  harnessId: HarnessId
  model?: string
  permissionMode: PermissionMode
  systemPrompt: string
  skillIds: string[]
  mcpServerIds: string[]
  strictMcp?: boolean
  builtIn?: boolean
  createdAt: number
  updatedAt: number
}

export type ChatSession = {
  id: string
  projectId: string
  harnessId: HarnessId
  title: string
  permissionMode: PermissionMode
  agentId?: string
  nativeSessionId?: string
  model?: string
  workflowId?: string
  workingDir?: string
  isRunning: boolean
  createdAt: number
  updatedAt: number
}

export type StageGateMode = 'human' | 'auto'

export type WorkflowStageDraft = {
  id: string
  name: string
  agentId?: string
  harnessId: HarnessId
  model?: string
  permissionMode: PermissionMode
  instruction: string
  gate: StageGateMode
  includeGitDiff: boolean
}

export type WorkflowTemplate = {
  id: string
  name: string
  description: string
  builtIn?: boolean
  stages: WorkflowStageDraft[]
}

export type WorkflowStageStatus =
  | 'pending'
  | 'running'
  | 'waiting_approval'
  | 'completed'
  | 'failed'

export type StageDiffSummary = {
  filesChanged: number
  additions: number
  deletions: number
}

export type GitFileChangeStatus = 'modified' | 'added' | 'deleted' | 'renamed' | 'untracked'

export type GitFileChange = {
  path: string
  status: GitFileChangeStatus
  additions: number
  deletions: number
}

export type GitRepoChanges = {
  isGitRepo: boolean
  branch?: string
  files: GitFileChange[]
  totalAdditions: number
  totalDeletions: number
}

export type WorkflowStageRun = WorkflowStageDraft & {
  sessionId: string
  status: WorkflowStageStatus
  outputSummary?: string
  diffSummary?: StageDiffSummary
  error?: string
  usage?: Usage
  startedAt?: number
  completedAt?: number
}

export type WorkflowRunStatus =
  | 'draft'
  | 'running'
  | 'waiting_approval'
  | 'completed'
  | 'failed'

export type WorkflowRun = {
  kingItemId?: string
  dependencies?: {workflowId:string; title:string; shareResult:boolean}[]
  handoffs?: {title:string; result:string}[]
  review?: import('./reviews').ReviewRound
  reviewOutdated?: boolean
  pullRequestUrl?: string
  id: string
  projectId: string
  title: string
  goal: string
  templateId?: string
  worktreePath?: string
  worktreeBranch?: string
  status: WorkflowRunStatus
  currentStageIndex: number
  stages: WorkflowStageRun[]
  createdAt: number
  updatedAt: number
}

export type CreateWorkflowInput = {
  projectId: string
  title?: string
  goal: string
  templateId?: string
  useWorktree?: boolean
  worktreeBranch?: string
  stages: WorkflowStageDraft[]
  autoStart?: boolean
}

export type SessionStreamEvent =
  | { type: 'king.progress'; revision:number; preview?:string; liveTools?: ToolCallRecord[] }
  | { type: 'catalog.updated';agents:AgentProfile[];workflowTemplates:WorkflowTemplate[] }
  | { type: 'king.updated'; king: import('./king').KingState }
  | { type: 'reviews.updated'; project: Project }
  | { type: 'session.updated'; session: ChatSession }
  | { type: 'message.created'; sessionId: string; message: ChatMessage }
  | { type: 'message.updated'; sessionId: string; message: ChatMessage }
  | { type: 'permission.requested'; request: PendingPermissionRequest }
  | { type: 'permission.resolved'; sessionId: string; requestId: string }
  | { type: 'workflow.updated'; workflow: WorkflowRun }
  | { type: 'workflow.deleted'; workflowId: string }

export type AppSnapshot = {
  king: import('./king').KingState
  pendingPermissions:Record<string, PendingPermissionRequest[]>
  projects: Project[]
  sessions: ChatSession[]
  workflows: WorkflowRun[]
  workflowTemplates: WorkflowTemplate[]
  agents: AgentProfile[]
  mcpServers: McpServerConfig[]
  skills: SkillSummary[]
  harnesses: HarnessStatus[]
}
