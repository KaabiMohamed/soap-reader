import { app, shell, BrowserWindow } from 'electron'
import { join } from 'path'
import { statSync, writeFileSync } from 'fs'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { registerIpcHandlers } from './ipc'

function createWindow(): void {
  // Create the browser window.
  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 800,
    minHeight: 500,
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  // Open a project passed on the command line (or via env in dev):
  //   soap-viewer /path/to/project
  const isDir = (p: string): boolean => {
    try {
      return statSync(p).isDirectory()
    } catch {
      return false
    }
  }
  const cliPath =
    process.env.SOAP_VIEWER_OPEN ??
    process.argv.slice(1).find((a) => a !== '.' && !a.startsWith('-') && isDir(a))
  if (cliPath) {
    mainWindow.webContents.once('did-finish-load', () => {
      mainWindow.webContents.send('project:openFolder', cliPath)
    })
  }

  // Dev-only: mirror renderer console errors/warnings to the terminal.
  if (is.dev) {
    mainWindow.webContents.on('console-message', (details) => {
      if (details.level === 'error' || details.level === 'warning') {
        console.log(`[renderer:${details.level}] ${details.message}`)
      }
    })
  }

  // Dev-only: run a page snippet and capture a screenshot after load
  // (for headless UI checks during development).
  const shotPath = process.env.SOAP_VIEWER_SCREENSHOT
  const evalSnippet = process.env.SOAP_VIEWER_EVAL
  if (is.dev && shotPath) {
    mainWindow.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        if (evalSnippet) {
          try {
            await mainWindow.webContents.executeJavaScript(evalSnippet)
          } catch (err) {
            console.error('[eval] failed:', err)
          }
          await new Promise((r) => setTimeout(r, 800))
        }
        const image = await mainWindow.webContents.capturePage()
        writeFileSync(shotPath, image.toPNG())
        console.log(`[screenshot] saved to ${shotPath}`)
      }, 2500)
    })
  }

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  // Set app user model id for windows
  electronApp.setAppUserModelId('dev.kaabi.soap-viewer')

  registerIpcHandlers()

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  createWindow()

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
