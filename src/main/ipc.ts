import { ipcMain, dialog, BrowserWindow } from 'electron'
import { Worker } from 'node:worker_threads'
import type { IpcApi, IpcChannel, ScanProgress } from '../shared/ipc-contract'
import type { Project } from '../shared/model'
import { getStoreData, setStoreData, rememberProject } from './store'
import { generateSample } from '../core/samplegen'
import { invokeSoap } from '../core/invoke/soap-client'
import scanWorkerPath from './scan-worker?modulePath'

/** Last scanned project, kept for sample generation lookups. */
let currentProject: Project | null = null

/** Typed wrapper around ipcMain.handle, checked against the IpcApi contract. */
function handle<C extends IpcChannel>(
  channel: C,
  handler: (req: IpcApi[C]['req']) => Promise<IpcApi[C]['res']> | IpcApi[C]['res']
): void {
  ipcMain.handle(channel, (_event, req) => handler(req))
}

export function registerIpcHandlers(): void {
  handle('dialog:pickFolder', async () => {
    const win = BrowserWindow.getFocusedWindow() ?? undefined
    const result = await dialog.showOpenDialog(win!, {
      title: 'Open project folder',
      properties: ['openDirectory']
    })
    if (result.canceled || result.filePaths.length === 0) return null
    const path = result.filePaths[0]
    rememberProject(path)
    return path
  })

  handle('project:scan', async ({ rootDir }) => {
    rememberProject(rootDir)
    const project = await runScanWorker(rootDir)
    currentProject = project
    return project
  })

  handle('sample:generate', async ({ serviceKey, port, operation, direction, soapVersion }) => {
    if (!currentProject) return { xml: '<!-- no project scanned -->' }
    return generateSample(currentProject, serviceKey, port, operation, direction, {
      soapVersion
    })
  })

  handle('soap:invoke', (req) => invokeSoap(req))

  handle('store:get', () => getStoreData())
  handle('store:set', (patch) => setStoreData(patch))
}

type WorkerMessage =
  | { type: 'progress'; progress: ScanProgress }
  | { type: 'done'; project: Project }
  | { type: 'error'; message: string }

function runScanWorker(rootDir: string): Promise<Project> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(scanWorkerPath, { workerData: { rootDir } })
    worker.on('message', (msg: WorkerMessage) => {
      if (msg.type === 'progress') {
        for (const win of BrowserWindow.getAllWindows()) {
          win.webContents.send('project:scanProgress', msg.progress)
        }
      } else if (msg.type === 'done') {
        resolve(msg.project)
        void worker.terminate()
      } else {
        reject(new Error(msg.message))
        void worker.terminate()
      }
    })
    worker.on('error', reject)
    worker.on('exit', (code) => {
      if (code !== 0) reject(new Error(`Scan worker exited with code ${code}`))
    })
  })
}
