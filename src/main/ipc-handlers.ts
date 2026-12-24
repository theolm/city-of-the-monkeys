import {
  clipboard,
  dialog,
  ipcMain,
  nativeImage,
  nativeTheme,
  net,
  shell,
  type BrowserWindow
} from 'electron'
import { statSync, writeFileSync, type Stats } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { IPC_CHANNELS } from '../shared/ipc-channels'
import type {
  AgentProfile,
  AppSnapshot,
  CreateWorkflowInput,
  HarnessId,
  McpServerConfig,
  PermissionMode,
  WorkflowTemplate
} from '../shared/types'
import type { LocalStore } from './storage/store'
import { discoverSkills } from './skills/skill-service'
import { discoverNativeMcpServers } from './mcp/mcp-discovery'
import type { ProjectService } from './projects/project-service'
import { commitAll, getFileDiff, getRepoChanges, revertFile } from './projects/git-service'
import { createWorktreePullRequest, mergeWorktreeBranch } from './projects/worktree-service'
import { resolveShellEnv } from './harnesses/cli-discovery'
import type { SessionManager } from './harnesses/session-manager'
import type { WorkflowRunner } from './workflows/workflow-runner'
import { renderWorkflowMarkdown } from './workflows/workflow-export'
import {
  describeFileLink,
  fetchRemoteImageAsDataUrl,
  isSafeToOpen,
  peekFileLink,
  readLocalImageAsDataUrl,
  resolveLocalPath
} from './media/local-file-service'
import { isRemoteUrl } from '../shared/file-links'
import type { LoadedChatImage, OpenFileLinkResult } from '../shared/types'

export function registerIpcHandlers(
  getWindow: () => BrowserWindow | null,
  store: LocalStore,
  projectService: ProjectService,
  sessionManager: SessionManager,
  workflowRunner: WorkflowRunner
): void {
  ipcMain.handle(IPC_CHANNELS.APP_GET_SNAPSHOT, async (): Promise<AppSnapshot> => {
    const harnesses = await sessionManager.getHarnesses()
    const installedIds = harnesses.filter((h) => h.installed).map((h) => h.id)
    store.reconcileBuiltInAgentHarnesses(installedIds)
    const projects = projectService.listProjects()
    return {
      projects,
      sessions: sessionManager.listSessions(),
      workflows: workflowRunner.listWorkflows(),
      workflowTemplates: store.listWorkflowTemplates(installedIds),
      agents: store.listAgents(),
      mcpServers: store.listMcpServers(),
      skills: discoverSkills(projects[0]?.path),
      harnesses
    }
  })

  ipcMain.handle(
    IPC_CHANNELS.APP_SET_NATIVE_THEME,
    (_event, mode: 'system' | 'light' | 'dark'): void => {
      if (mode === 'system' || mode === 'light' || mode === 'dark') {
        nativeTheme.themeSource = mode
      }
    }
  )

  ipcMain.handle(IPC_CHANNELS.HARNESS_REFRESH, async () => {
    const harnesses = await sessionManager.refreshHarnesses()
    const installedIds = harnesses.filter((h) => h.installed).map((h) => h.id)
    store.reconcileBuiltInAgentHarnesses(installedIds)
    return harnesses
  })

  ipcMain.handle(IPC_CHANNELS.PROJECT_PICK_AND_ADD, async () => {
    const win = getWindow()
    const result = win
      ? await dialog.showOpenDialog(win, {
          title: 'Adicionar repositório local',
          buttonLabel: 'Adicionar',
          properties: ['openDirectory', 'createDirectory']
        })
      : await dialog.showOpenDialog({
          title: 'Adicionar repositório local',
          buttonLabel: 'Adicionar',
          properties: ['openDirectory', 'createDirectory']
        })

    if (result.canceled || result.filePaths.length === 0) {
      return null
    }
    return projectService.addLocalPath(result.filePaths[0])
  })

  ipcMain.handle(IPC_CHANNELS.PROJECT_ADD_PATH, async (_event, dirPath: string) => {
    return projectService.addLocalPath(dirPath)
  })

  ipcMain.handle(IPC_CHANNELS.PROJECT_REMOVE, async (_event, projectId: string) => {
    const removedSessionIds = projectService.removeProject(projectId)
    await sessionManager.disposeProjectSessions(removedSessionIds)
    return { removedSessionIds }
  })

  ipcMain.handle(IPC_CHANNELS.PROJECT_REFRESH_GIT, async (_event, projectId: string) => {
    return projectService.refreshGit(projectId)
  })

  ipcMain.handle(
    IPC_CHANNELS.SESSION_CREATE,
    (_event, projectId: string, harnessId: HarnessId, permissionMode?: PermissionMode) => {
      return sessionManager.createSession(projectId, harnessId, permissionMode ?? 'ask')
    }
  )

  ipcMain.handle(IPC_CHANNELS.SESSION_DELETE, async (_event, sessionId: string) => {
    await sessionManager.deleteSession(sessionId)
  })

  ipcMain.handle(IPC_CHANNELS.SESSION_RENAME, (_event, sessionId: string, title: string) => {
    return sessionManager.renameSession(sessionId, title)
  })

  ipcMain.handle(
    IPC_CHANNELS.SESSION_SET_PERMISSION_MODE,
    (_event, sessionId: string, permissionMode: PermissionMode) => {
      return sessionManager.setPermissionMode(sessionId, permissionMode)
    }
  )

  ipcMain.handle(IPC_CHANNELS.SESSION_GET_MESSAGES, (_event, sessionId: string) => {
    return sessionManager.getMessages(sessionId)
  })

  ipcMain.handle(IPC_CHANNELS.SESSION_GET_PENDING_PERMISSIONS, (_event, sessionId: string) => {
    return sessionManager.getPendingPermissions(sessionId)
  })

  ipcMain.handle(IPC_CHANNELS.SESSION_SEND_MESSAGE, async (_event, sessionId: string, text: string) => {
    await sessionManager.sendMessage(sessionId, text)
  })

  ipcMain.handle(IPC_CHANNELS.SESSION_STOP, async (_event, sessionId: string) => {
    await sessionManager.stopTurn(sessionId)
  })

  ipcMain.handle(
    IPC_CHANNELS.SESSION_RESPOND_PERMISSION,
    (_event, requestId: string, optionId: string) => {
      sessionManager.respondPermission(requestId, optionId)
    }
  )

  ipcMain.handle(IPC_CHANNELS.WORKFLOW_CREATE, async (_event, input: CreateWorkflowInput) => {
    return workflowRunner.createWorkflow(input)
  })

  ipcMain.handle(IPC_CHANNELS.WORKFLOW_DELETE, async (_event, workflowId: string) => {
    await workflowRunner.deleteWorkflow(workflowId)
  })

  ipcMain.handle(
    IPC_CHANNELS.WORKFLOW_RUN_STAGE,
    async (_event, workflowId: string, stageIndex: number) => {
      void workflowRunner.runStage(workflowId, stageIndex)
    }
  )

  ipcMain.handle(IPC_CHANNELS.WORKFLOW_APPROVE_AND_ADVANCE, async (_event, workflowId: string) => {
    await workflowRunner.approveAndAdvance(workflowId)
  })

  ipcMain.handle(IPC_CHANNELS.WORKFLOW_STOP, async (_event, workflowId: string) => {
    await workflowRunner.stopWorkflow(workflowId)
  })

  ipcMain.handle(IPC_CHANNELS.WORKFLOW_SAVE_TEMPLATE, (_event, template: WorkflowTemplate) => {
    return workflowRunner.saveTemplate(template)
  })

  ipcMain.handle(IPC_CHANNELS.WORKFLOW_DELETE_TEMPLATE, (_event, templateId: string) => {
    workflowRunner.deleteTemplate(templateId)
    return workflowRunner.listTemplates()
  })

  ipcMain.handle(IPC_CHANNELS.AGENT_SAVE, (_event, agent: AgentProfile) => {
    const now = Date.now()
    const saved = store.saveAgent({
      ...agent,
      id: agent.id || `agent-${randomUUID().slice(0, 8)}`,
      createdAt: agent.createdAt || now,
      updatedAt: now
    })
    return saved
  })

  ipcMain.handle(IPC_CHANNELS.AGENT_DELETE, (_event, agentId: string) => {
    store.deleteAgent(agentId)
    return store.listAgents()
  })

  ipcMain.handle(IPC_CHANNELS.MCP_SAVE, (_event, server: McpServerConfig) => {
    return store.saveMcpServer({
      ...server,
      id: server.id || `mcp-${randomUUID().slice(0, 8)}`
    })
  })

  ipcMain.handle(IPC_CHANNELS.MCP_DELETE, (_event, serverId: string) => {
    store.deleteMcpServer(serverId)
    return {
      mcpServers: store.listMcpServers(),
      agents: store.listAgents()
    }
  })

  ipcMain.handle(IPC_CHANNELS.MCP_DISCOVER_NATIVE, (_event, projectId?: string) => {
    const project = projectId
      ? projectService.listProjects().find((p) => p.id === projectId)
      : projectService.listProjects()[0]
    return discoverNativeMcpServers(project?.path)
  })

  ipcMain.handle(IPC_CHANNELS.SKILLS_LIST, (_event, projectId?: string) => {
    const project = projectId
      ? projectService.listProjects().find((p) => p.id === projectId)
      : projectService.listProjects()[0]
    return discoverSkills(project?.path)
  })

  ipcMain.handle(IPC_CHANNELS.WORKFLOW_MERGE_WORKTREE, async (_event, workflowId: string) => {
    const wf = workflowRunner.listWorkflows().find((w) => w.id === workflowId)
    if (!wf || !wf.worktreePath || !wf.worktreeBranch) {
      throw new Error('Este workflow não está rodando em um Git Worktree isolado.')
    }
    const project = projectService.listProjects().find((p) => p.id === wf.projectId)
    if (!project) throw new Error(`Project not found: ${wf.projectId}`)
    return mergeWorktreeBranch(project.path, wf.worktreePath, wf.worktreeBranch)
  })

  ipcMain.handle(IPC_CHANNELS.WORKFLOW_CREATE_PR, async (_event, workflowId: string) => {
    const wf = workflowRunner.listWorkflows().find((w) => w.id === workflowId)
    if (!wf || !wf.worktreePath || !wf.worktreeBranch) {
      throw new Error('Este workflow não está rodando em um Git Worktree isolado.')
    }
    const project = projectService.listProjects().find((p) => p.id === wf.projectId)
    if (!project) throw new Error(`Project not found: ${wf.projectId}`)
    const env = await resolveShellEnv()
    const body = renderWorkflowMarkdown(wf, project.name)
    const result = await createWorktreePullRequest(
      wf.worktreePath,
      wf.worktreeBranch,
      wf.title,
      body,
      env
    )
    if (result.url) {
      void shell.openExternal(result.url)
    }
    return result
  })

  ipcMain.handle(IPC_CHANNELS.WORKFLOW_EXPORT_MARKDOWN, async (_event, workflowId: string) => {
    const wf = workflowRunner.listWorkflows().find((w) => w.id === workflowId)
    if (!wf) throw new Error(`Workflow not found: ${workflowId}`)
    const project = projectService.listProjects().find((p) => p.id === wf.projectId)
    const markdown = renderWorkflowMarkdown(wf, project?.name ?? 'Repositório')
    const win = getWindow()
    const defaultName = `${wf.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'workflow'}.md`
    const res = win
      ? await dialog.showSaveDialog(win, {
          title: 'Exportar relatório do workflow',
          defaultPath: defaultName,
          filters: [{ name: 'Markdown', extensions: ['md'] }]
        })
      : await dialog.showSaveDialog({
          title: 'Exportar relatório do workflow',
          defaultPath: defaultName,
          filters: [{ name: 'Markdown', extensions: ['md'] }]
        })

    if (res.canceled || !res.filePath) {
      return { savedPath: null }
    }
    writeFileSync(res.filePath, markdown, 'utf-8')
    return { savedPath: res.filePath }
  })

  const resolveGitDir = (projectId: string, workflowId?: string): string | null => {
    const project = projectService.listProjects().find((p) => p.id === projectId)
    if (!project) return null
    if (workflowId) {
      const wf = workflowRunner.listWorkflows().find((w) => w.id === workflowId)
      if (wf && wf.projectId === projectId && wf.worktreePath) {
        return wf.worktreePath
      }
    }
    return project.path
  }

  ipcMain.handle(
    IPC_CHANNELS.GIT_GET_CHANGES,
    async (_event, projectId: string, workflowId?: string) => {
      const dir = resolveGitDir(projectId, workflowId)
      if (!dir) {
        return { isGitRepo: false, files: [], totalAdditions: 0, totalDeletions: 0 }
      }
      return getRepoChanges(dir)
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.GIT_GET_FILE_DIFF,
    async (_event, projectId: string, filePath: string, untracked?: boolean, workflowId?: string) => {
      const dir = resolveGitDir(projectId, workflowId)
      if (!dir) return ''
      return getFileDiff(dir, filePath, Boolean(untracked))
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.GIT_REVERT_FILE,
    async (_event, projectId: string, filePath: string, untracked?: boolean, workflowId?: string) => {
      const dir = resolveGitDir(projectId, workflowId)
      if (!dir) throw new Error(`Project not found: ${projectId}`)
      await revertFile(dir, filePath, Boolean(untracked))
    }
  )

  /** Working directory used to resolve relative file links rendered in a session transcript. */
  const resolveSessionBaseDir = (sessionId?: string | null): string | undefined => {
    if (!sessionId) return undefined
    const session = sessionManager.listSessions().find((s) => s.id === sessionId)
    if (!session) return undefined
    if (session.workingDir) return session.workingDir
    return projectService.listProjects().find((p) => p.id === session.projectId)?.path
  }

  ipcMain.handle(
    IPC_CHANNELS.FILE_RESOLVE_LINK,
    async (_event, sessionId: string | null, href: string) => {
      if (typeof href !== 'string') return null
      return describeFileLink(href, resolveSessionBaseDir(sessionId))
    }
  )

  ipcMain.handle(IPC_CHANNELS.FILE_PEEK_LINK, async (_event, sessionId: string | null, href: string) => {
    if (typeof href !== 'string') return null
    return peekFileLink(href, resolveSessionBaseDir(sessionId))
  })

  ipcMain.handle(
    IPC_CHANNELS.FILE_OPEN_LINK,
    async (_event, sessionId: string | null, href: string): Promise<OpenFileLinkResult> => {
      const resolved = typeof href === 'string' ? resolveLocalPath(href, resolveSessionBaseDir(sessionId)) : null
      if (!resolved) throw new Error('Not a local file link.')
      let stat: Stats
      try {
        stat = statSync(resolved.absPath)
      } catch {
        throw new Error(`File not found: ${resolved.absPath}`)
      }
      if (!isSafeToOpen(resolved.absPath, stat.isDirectory(), stat.mode)) {
        shell.showItemInFolder(resolved.absPath)
        return { revealed: true }
      }
      const error = await shell.openPath(resolved.absPath)
      if (error) throw new Error(error)
      return { revealed: false }
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.FILE_REVEAL_LINK,
    async (_event, sessionId: string | null, href: string) => {
      const resolved = typeof href === 'string' ? resolveLocalPath(href, resolveSessionBaseDir(sessionId)) : null
      if (!resolved) throw new Error('Not a local file link.')
      shell.showItemInFolder(resolved.absPath)
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.MEDIA_LOAD_IMAGE,
    async (_event, sessionId: string | null, src: string): Promise<LoadedChatImage> => {
      if (typeof src !== 'string' || !src.trim()) throw new Error('Missing image source.')
      if (isRemoteUrl(src)) {
        return { dataUrl: await fetchRemoteImageAsDataUrl(src.trim(), (url, init) => net.fetch(url, init)) }
      }
      const resolved = resolveLocalPath(src, resolveSessionBaseDir(sessionId))
      if (!resolved) throw new Error(`Unsupported image source: ${src}`)
      return {
        dataUrl: await readLocalImageAsDataUrl(resolved.absPath),
        absPath: resolved.absPath
      }
    }
  )

  ipcMain.handle(IPC_CHANNELS.MEDIA_COPY_IMAGE, (_event, dataUrl: string) => {
    if (typeof dataUrl !== 'string' || !/^data:image\/(png|jpe?g);base64,/i.test(dataUrl)) {
      throw new Error('Only PNG or JPEG data URLs can be copied.')
    }
    const image = nativeImage.createFromDataURL(dataUrl)
    if (image.isEmpty()) throw new Error('Could not decode image.')
    clipboard.writeImage(image)
  })

  ipcMain.handle(
    IPC_CHANNELS.GIT_COMMIT_ALL,
    async (_event, projectId: string, message: string, workflowId?: string) => {
      const dir = resolveGitDir(projectId, workflowId)
      if (!dir) throw new Error(`Project not found: ${projectId}`)
      return commitAll(dir, message)
    }
  )
}
