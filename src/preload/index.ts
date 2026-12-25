import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { IPC_CHANNELS } from '../shared/ipc-channels'
import type {
  AgentProfile,
  AppSnapshot,
  ChatMessage,
  ChatSession,
  ComposerAttachment,
  CreateWorkflowInput,
  DiscoveredMcpServer,
  FilePeek,
  LoadedChatImage,
  OpenFileLinkResult,
  ResolvedFileLink,
  GitRepoChanges,
  HarnessId,
  HarnessStatus,
  McpServerConfig,
  PendingPermissionRequest,
  PermissionMode,
  Project,
  SessionStreamEvent,
  SkillSummary,
  WorkflowRun,
  WorkflowTemplate
} from '../shared/types'

export type ElectronApi = {
  kingCommand: (revision: number, command: import('../shared/king').KingCommand) => Promise<void>
  saveReviewSettings: (id: string, settings: import('../shared/reviews').ReviewSettings) => Promise<void>
  checkReviews: (id: string) => Promise<void>
  startReview: (id: string, reference: string) => Promise<string | null>
  getSnapshot: () => Promise<AppSnapshot>
  setNativeTheme: (mode: 'system' | 'light' | 'dark') => Promise<void>
  refreshHarnesses: () => Promise<HarnessStatus[]>
  pickAndAddProject: () => Promise<Project | null>
  addProjectPath: (dirPath: string) => Promise<Project>
  removeProject: (projectId: string) => Promise<{ removedSessionIds: string[] }>
  refreshProjectGit: (projectId: string) => Promise<Project | undefined>
  createSession: (
    projectId: string,
    harnessId: HarnessId,
    permissionMode?: PermissionMode
  ) => Promise<ChatSession>
  deleteSession: (sessionId: string) => Promise<void>
  renameSession: (sessionId: string, title: string) => Promise<ChatSession | undefined>
  setPermissionMode: (
    sessionId: string,
    permissionMode: PermissionMode
  ) => Promise<ChatSession | undefined>
  setSessionModel: (sessionId: string, model?: string) => Promise<ChatSession | undefined>
  getMessages: (sessionId: string) => Promise<ChatMessage[]>
  getPendingPermissions: (sessionId: string) => Promise<PendingPermissionRequest[]>
  sendMessage: (sessionId: string, text: string, attachmentPaths?: string[]) => Promise<void>
  stopTurn: (sessionId: string) => Promise<void>
  respondPermission: (requestId: string, optionId: string) => Promise<void>
  createWorkflow: (input: CreateWorkflowInput) => Promise<WorkflowRun>
  deleteWorkflow: (workflowId: string) => Promise<void>
  runWorkflowStage: (workflowId: string, stageIndex: number) => Promise<void>
  approveAndAdvanceWorkflow: (workflowId: string) => Promise<void>
  stopWorkflow: (workflowId: string) => Promise<void>
  saveWorkflowTemplate: (template: WorkflowTemplate) => Promise<WorkflowTemplate>
  deleteWorkflowTemplate: (templateId: string) => Promise<WorkflowTemplate[]>
  mergeWorkflowWorktree: (workflowId: string) => Promise<{ mergedInto: string; sha: string }>
  createWorkflowPullRequest: (workflowId: string) => Promise<{ url: string }>
  exportWorkflowMarkdown: (workflowId: string) => Promise<{ savedPath: string | null }>
  saveAgent: (agent: AgentProfile) => Promise<AgentProfile>
  deleteAgent: (agentId: string) => Promise<AgentProfile[]>
  saveMcpServer: (server: McpServerConfig) => Promise<McpServerConfig>
  deleteMcpServer: (serverId: string) => Promise<{ mcpServers: McpServerConfig[]; agents: AgentProfile[] }>
  discoverNativeMcpServers: (projectId?: string) => Promise<DiscoveredMcpServer[]>
  listSkills: (projectId?: string) => Promise<SkillSummary[]>
  getGitChanges: (projectId: string, workflowId?: string) => Promise<GitRepoChanges>
  getGitFileDiff: (
    projectId: string,
    filePath: string,
    untracked?: boolean,
    workflowId?: string
  ) => Promise<string>
  revertGitFile: (
    projectId: string,
    filePath: string,
    untracked?: boolean,
    workflowId?: string
  ) => Promise<void>
  commitAllGit: (
    projectId: string,
    message: string,
    workflowId?: string
  ) => Promise<{ sha: string }>
  /** Resolves a Markdown file link relative to the session working directory. */
  resolveFileLink: (sessionId: string | null, href: string) => Promise<ResolvedFileLink | null>
  peekFileLink: (sessionId: string | null, href: string) => Promise<FilePeek | null>
  openFileLink: (sessionId: string | null, href: string) => Promise<OpenFileLinkResult>
  revealFileLink: (sessionId: string | null, href: string) => Promise<void>
  /** Loads a local or remote image as a data URL so the renderer CSP stays strict. */
  loadChatImage: (sessionId: string | null, src: string) => Promise<LoadedChatImage>
  copyImageToClipboard: (pngOrJpegDataUrl: string) => Promise<void>
  listWorkspaceFiles: (sessionId: string | null) => Promise<string[]>
  pickComposerAttachments: (sessionId: string | null) => Promise<ComposerAttachment[]>
  inspectComposerAttachment: (
    sessionId: string | null,
    filePath: string
  ) => Promise<ComposerAttachment | null>
  saveClipboardImage: (
    sessionId: string | null,
    base64: string,
    mimeType: string
  ) => Promise<ComposerAttachment>
  /** Resolves a dragged/dropped File object to its local filesystem path via Electron webUtils. */
  getPathForFile: (file: File) => string
  onSessionEvent: (listener: (event: SessionStreamEvent) => void) => () => void
}

const api: ElectronApi = {
  kingCommand: (revision, command) => ipcRenderer.invoke(IPC_CHANNELS.KING_COMMAND, revision, command),
  saveReviewSettings: (id, settings) => ipcRenderer.invoke(IPC_CHANNELS.REVIEW_SAVE, id, settings),
  checkReviews: (id) => ipcRenderer.invoke(IPC_CHANNELS.REVIEW_CHECK, id),
  startReview: (id, reference) => ipcRenderer.invoke(IPC_CHANNELS.REVIEW_START, id, reference),
  getSnapshot: () => ipcRenderer.invoke(IPC_CHANNELS.APP_GET_SNAPSHOT),
  setNativeTheme: (mode) => ipcRenderer.invoke(IPC_CHANNELS.APP_SET_NATIVE_THEME, mode),
  refreshHarnesses: () => ipcRenderer.invoke(IPC_CHANNELS.HARNESS_REFRESH),
  pickAndAddProject: () => ipcRenderer.invoke(IPC_CHANNELS.PROJECT_PICK_AND_ADD),
  addProjectPath: (dirPath) => ipcRenderer.invoke(IPC_CHANNELS.PROJECT_ADD_PATH, dirPath),
  removeProject: (projectId) => ipcRenderer.invoke(IPC_CHANNELS.PROJECT_REMOVE, projectId),
  refreshProjectGit: (projectId) => ipcRenderer.invoke(IPC_CHANNELS.PROJECT_REFRESH_GIT, projectId),
  createSession: (projectId, harnessId, permissionMode) =>
    ipcRenderer.invoke(IPC_CHANNELS.SESSION_CREATE, projectId, harnessId, permissionMode),
  deleteSession: (sessionId) => ipcRenderer.invoke(IPC_CHANNELS.SESSION_DELETE, sessionId),
  renameSession: (sessionId, title) =>
    ipcRenderer.invoke(IPC_CHANNELS.SESSION_RENAME, sessionId, title),
  setPermissionMode: (sessionId, permissionMode) =>
    ipcRenderer.invoke(IPC_CHANNELS.SESSION_SET_PERMISSION_MODE, sessionId, permissionMode),
  setSessionModel: (sessionId, model) =>
    ipcRenderer.invoke(IPC_CHANNELS.SESSION_SET_MODEL, sessionId, model),
  getMessages: (sessionId) => ipcRenderer.invoke(IPC_CHANNELS.SESSION_GET_MESSAGES, sessionId),
  getPendingPermissions: (sessionId) =>
    ipcRenderer.invoke(IPC_CHANNELS.SESSION_GET_PENDING_PERMISSIONS, sessionId),
  sendMessage: (sessionId, text, attachmentPaths) =>
    ipcRenderer.invoke(IPC_CHANNELS.SESSION_SEND_MESSAGE, sessionId, text, attachmentPaths),
  stopTurn: (sessionId) => ipcRenderer.invoke(IPC_CHANNELS.SESSION_STOP, sessionId),
  respondPermission: (requestId, optionId) =>
    ipcRenderer.invoke(IPC_CHANNELS.SESSION_RESPOND_PERMISSION, requestId, optionId),
  createWorkflow: (input) => ipcRenderer.invoke(IPC_CHANNELS.WORKFLOW_CREATE, input),
  deleteWorkflow: (workflowId) => ipcRenderer.invoke(IPC_CHANNELS.WORKFLOW_DELETE, workflowId),
  runWorkflowStage: (workflowId, stageIndex) =>
    ipcRenderer.invoke(IPC_CHANNELS.WORKFLOW_RUN_STAGE, workflowId, stageIndex),
  approveAndAdvanceWorkflow: (workflowId) =>
    ipcRenderer.invoke(IPC_CHANNELS.WORKFLOW_APPROVE_AND_ADVANCE, workflowId),
  stopWorkflow: (workflowId) => ipcRenderer.invoke(IPC_CHANNELS.WORKFLOW_STOP, workflowId),
  saveWorkflowTemplate: (template) =>
    ipcRenderer.invoke(IPC_CHANNELS.WORKFLOW_SAVE_TEMPLATE, template),
  deleteWorkflowTemplate: (templateId) =>
    ipcRenderer.invoke(IPC_CHANNELS.WORKFLOW_DELETE_TEMPLATE, templateId),
  mergeWorkflowWorktree: (workflowId) =>
    ipcRenderer.invoke(IPC_CHANNELS.WORKFLOW_MERGE_WORKTREE, workflowId),
  createWorkflowPullRequest: (workflowId) =>
    ipcRenderer.invoke(IPC_CHANNELS.WORKFLOW_CREATE_PR, workflowId),
  exportWorkflowMarkdown: (workflowId) =>
    ipcRenderer.invoke(IPC_CHANNELS.WORKFLOW_EXPORT_MARKDOWN, workflowId),
  saveAgent: (agent) => ipcRenderer.invoke(IPC_CHANNELS.AGENT_SAVE, agent),
  deleteAgent: (agentId) => ipcRenderer.invoke(IPC_CHANNELS.AGENT_DELETE, agentId),
  saveMcpServer: (server) => ipcRenderer.invoke(IPC_CHANNELS.MCP_SAVE, server),
  deleteMcpServer: (serverId) => ipcRenderer.invoke(IPC_CHANNELS.MCP_DELETE, serverId),
  discoverNativeMcpServers: (projectId) =>
    ipcRenderer.invoke(IPC_CHANNELS.MCP_DISCOVER_NATIVE, projectId),
  listSkills: (projectId) => ipcRenderer.invoke(IPC_CHANNELS.SKILLS_LIST, projectId),
  getGitChanges: (projectId, workflowId) =>
    ipcRenderer.invoke(IPC_CHANNELS.GIT_GET_CHANGES, projectId, workflowId),
  getGitFileDiff: (projectId, filePath, untracked, workflowId) =>
    ipcRenderer.invoke(IPC_CHANNELS.GIT_GET_FILE_DIFF, projectId, filePath, untracked, workflowId),
  revertGitFile: (projectId, filePath, untracked, workflowId) =>
    ipcRenderer.invoke(IPC_CHANNELS.GIT_REVERT_FILE, projectId, filePath, untracked, workflowId),
  commitAllGit: (projectId, message, workflowId) =>
    ipcRenderer.invoke(IPC_CHANNELS.GIT_COMMIT_ALL, projectId, message, workflowId),
  resolveFileLink: (sessionId, href) =>
    ipcRenderer.invoke(IPC_CHANNELS.FILE_RESOLVE_LINK, sessionId, href),
  peekFileLink: (sessionId, href) => ipcRenderer.invoke(IPC_CHANNELS.FILE_PEEK_LINK, sessionId, href),
  openFileLink: (sessionId, href) => ipcRenderer.invoke(IPC_CHANNELS.FILE_OPEN_LINK, sessionId, href),
  revealFileLink: (sessionId, href) =>
    ipcRenderer.invoke(IPC_CHANNELS.FILE_REVEAL_LINK, sessionId, href),
  loadChatImage: (sessionId, src) => ipcRenderer.invoke(IPC_CHANNELS.MEDIA_LOAD_IMAGE, sessionId, src),
  copyImageToClipboard: (dataUrl) => ipcRenderer.invoke(IPC_CHANNELS.MEDIA_COPY_IMAGE, dataUrl),
  listWorkspaceFiles: (sessionId) =>
    ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_LIST_FILES, sessionId),
  pickComposerAttachments: (sessionId) =>
    ipcRenderer.invoke(IPC_CHANNELS.COMPOSER_PICK_ATTACHMENTS, sessionId),
  inspectComposerAttachment: (sessionId, filePath) =>
    ipcRenderer.invoke(IPC_CHANNELS.COMPOSER_INSPECT_ATTACHMENT, sessionId, filePath),
  saveClipboardImage: (sessionId, base64, mimeType) =>
    ipcRenderer.invoke(IPC_CHANNELS.COMPOSER_SAVE_CLIPBOARD_IMAGE, sessionId, base64, mimeType),
  getPathForFile: (file) => webUtils.getPathForFile(file),
  onSessionEvent: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: SessionStreamEvent): void => {
      listener(payload)
    }
    ipcRenderer.on(IPC_CHANNELS.SESSION_EVENT, handler)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.SESSION_EVENT, handler)
    }
  }
}

contextBridge.exposeInMainWorld('api', api)
