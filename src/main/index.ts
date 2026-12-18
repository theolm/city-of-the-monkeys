import { app, BrowserWindow, shell } from 'electron'
import { join } from 'node:path'
import { IPC_CHANNELS } from '../shared/ipc-channels'
import type { SessionStreamEvent } from '../shared/types'
import { LocalStore } from './storage/store'
import { ProjectService } from './projects/project-service'
import { SessionManager } from './harnesses/session-manager'
import { WorkflowRunner } from './workflows/workflow-runner'
import { registerIpcHandlers } from './ipc-handlers'

let mainWindow: BrowserWindow | null = null
let sessionManager: SessionManager | null = null

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 860,
    minHeight: 560,
    show: false,
    backgroundColor: '#161618',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: process.platform === 'darwin' ? { x: 14, y: 12 } : undefined,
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
    void shell.openExternal(details.url)
    return { action: 'deny' }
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

  const dataDir = join(app.getPath('userData'), 'city-of-the-monkeys-data')
  const store = new LocalStore(dataDir)
  const projectService = new ProjectService(store)

  const emitEvent = (event: SessionStreamEvent): void => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.SESSION_EVENT, event)
    }
  }

  sessionManager = new SessionManager(store, emitEvent)
  const workflowRunner = new WorkflowRunner(store, sessionManager, emitEvent)
  registerIpcHandlers(() => mainWindow, projectService, sessionManager, workflowRunner)

  mainWindow = createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createWindow()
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
