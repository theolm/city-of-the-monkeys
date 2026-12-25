import {
  app,
  BrowserWindow,
  dialog,
  Menu,
  nativeImage,
  nativeTheme,
  Notification,
  shell,
  type MenuItemConstructorOptions
} from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { IPC_CHANNELS } from '../shared/ipc-channels'
import type { SessionStreamEvent } from '../shared/types'
import { LocalStore } from './storage/store'
import { ProjectService } from './projects/project-service'
import { SessionManager } from './harnesses/session-manager'
import { ReviewService } from './projects/review-service'
import { WorkflowRunner } from './workflows/workflow-runner'
import { registerIpcHandlers } from './ipc-handlers'

let mainWindow: BrowserWindow | null = null
let sessionManager: SessionManager | null = null

function resolveAppIconPath(): string | undefined {
  const candidates = [
    join(__dirname, '../../build/icon.png'),
    join(process.resourcesPath, 'icon.png')
  ]
  return candidates.find((candidate) => existsSync(candidate))
}

function setupApplicationMenu(): void {
  if (process.platform !== 'darwin') return

  const template: MenuItemConstructorOptions[] = [
    {
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'pasteAndMatchStyle' },
        { role: 'delete' },
        { role: 'selectAll' }
      ]
    },
    {
      label: 'View',
      submenu: [
        ...(!app.isPackaged
          ? ([
              { role: 'reload' },
              { role: 'forceReload' },
              { role: 'toggleDevTools' },
              { type: 'separator' }
            ] as MenuItemConstructorOptions[])
          : []),
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        { type: 'separator' },
        { role: 'front' }
      ]
    }
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function createWindow(iconPath?: string): BrowserWindow {
  const isMac = process.platform === 'darwin'
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 860,
    minHeight: 560,
    show: false,
    icon: iconPath,
    backgroundColor: isMac ? '#00000000' : nativeTheme.shouldUseDarkColors ? '#15161D' : '#FAFAFC',
    vibrancy: isMac ? 'under-window' : undefined,
    visualEffectState: isMac ? 'followWindow' : undefined,
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    trafficLightPosition: isMac ? { x: 16, y: 17 } : undefined,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  win.on('ready-to-show', () => {
    win.show()
  })

  win.webContents.setWindowOpenHandler((details) => {
    if (/^(https?:\/\/|mailto:)/i.test(details.url)) {
      void shell.openExternal(details.url)
    }
    return { action: 'deny' }
  })

  // Never let rendered chat content navigate the app window away from the renderer bundle.
  win.webContents.on('will-navigate', (event, url) => {
    const stripHash = (value: string): string => value.split('#')[0]
    if (stripHash(url) === stripHash(win.webContents.getURL())) return
    event.preventDefault()
    if (/^(https?:\/\/|mailto:)/i.test(url)) {
      void shell.openExternal(url)
    }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return win
}

app.whenReady().then(() => {
  app.setName('City of the Monkeys')
  setupApplicationMenu()

  const appIconPath = resolveAppIconPath()
  if (process.platform === 'darwin' && !app.isPackaged && appIconPath && app.dock) {
    const dockIcon = nativeImage.createFromPath(appIconPath)
    if (!dockIcon.isEmpty()) {
      app.dock.setIcon(dockIcon)
    }
  }

  const dataDir = join(app.getPath('userData'), 'city-of-the-monkeys-data')
  const store = new LocalStore(dataDir)
  const projectService = new ProjectService(store)

  const lastWorkflowStatus = new Map<string, string>()

  const notifyIfBackground = (title: string, body: string): void => {
    if (!Notification.isSupported()) return
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isFocused()) return
    const notification = new Notification({ title, body })
    notification.on('click', () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) mainWindow.restore()
        mainWindow.show()
        mainWindow.focus()
      }
    })
    notification.show()
  }

  const emitEvent = (event: SessionStreamEvent): void => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.SESSION_EVENT, event)
    }

    if (event.type === 'permission.requested') {
      notifyIfBackground('Aprovação necessária', event.request.title)
      return
    }

    if (event.type === 'workflow.updated') {
      const prevStatus = lastWorkflowStatus.get(event.workflow.id)
      lastWorkflowStatus.set(event.workflow.id, event.workflow.status)
      if (prevStatus === event.workflow.status) return

      if (event.workflow.status === 'waiting_approval') {
        const stage = event.workflow.stages[event.workflow.currentStageIndex]
        notifyIfBackground(
          'Etapa aguardando aprovação',
          `${event.workflow.title} — ${stage?.name ?? 'Revisar'}`
        )
      } else if (event.workflow.status === 'completed') {
        notifyIfBackground('Workflow concluído', event.workflow.title)
      } else if (event.workflow.status === 'failed') {
        notifyIfBackground('Workflow falhou', event.workflow.title)
      }
    }
  }

  sessionManager = new SessionManager(store, emitEvent)
  const workflowRunner = new WorkflowRunner(store, sessionManager, emitEvent)
  const reviews = new ReviewService(store, workflowRunner, emitEvent, async (script, url) => {
    const result = await dialog.showMessageBox({
      type: 'warning', message: 'Run the setup script in this PR checkout?',
      detail: `${url}\n\n${script}`, buttons: ['Cancel', 'Run script'], cancelId: 0, defaultId: 0
    })
    return result.response === 1
  })
  registerIpcHandlers(() => mainWindow, store, projectService, sessionManager, workflowRunner, reviews)
  workflowRunner.resumeDependencies()
  reviews.poll()
  const timer = setInterval(() => reviews.poll(), 120_000)
  app.once('before-quit', () => clearInterval(timer))

  mainWindow = createWindow(appIconPath)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createWindow(appIconPath)
    }
  })
})

app.on('before-quit', () => {
  if (sessionManager) {
    void sessionManager.disposeAll()
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
