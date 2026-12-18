import { dialog, ipcMain, type BrowserWindow } from 'electron'
import { IPC_CHANNELS } from '../shared/ipc-channels'
import type {
  AppSnapshot,
  CreateWorkflowInput,
  HarnessId,
  PermissionMode,
  WorkflowTemplate
} from '../shared/types'
import type { ProjectService } from './projects/project-service'
import type { SessionManager } from './harnesses/session-manager'
import type { WorkflowRunner } from './workflows/workflow-runner'

export function registerIpcHandlers(
  getWindow: () => BrowserWindow | null,
  projectService: ProjectService,
  sessionManager: SessionManager,
  workflowRunner: WorkflowRunner
): void {
  ipcMain.handle(IPC_CHANNELS.APP_GET_SNAPSHOT, async (): Promise<AppSnapshot> => {
    const harnesses = await sessionManager.getHarnesses()
    return {
      projects: projectService.listProjects(),
      sessions: sessionManager.listSessions(),
      workflows: workflowRunner.listWorkflows(),
      workflowTemplates: workflowRunner.listTemplates(),
      harnesses
    }
  })

  ipcMain.handle(IPC_CHANNELS.HARNESS_REFRESH, async () => {
    return sessionManager.refreshHarnesses()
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

  ipcMain.handle(IPC_CHANNELS.WORKFLOW_CREATE, (_event, input: CreateWorkflowInput) => {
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
}
