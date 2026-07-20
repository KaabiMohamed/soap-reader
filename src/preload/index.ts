import { contextBridge, ipcRenderer } from 'electron'
import type { IpcChannel, RendererApi, ScanProgress } from '../shared/ipc-contract'

function invoke<C extends IpcChannel>(channel: C) {
  return (req: unknown) => ipcRenderer.invoke(channel, req)
}

const api: RendererApi = {
  'dialog:pickFolder': invoke('dialog:pickFolder'),
  'project:scan': invoke('project:scan'),
  'sample:generate': invoke('sample:generate'),
  'soap:invoke': invoke('soap:invoke'),
  'store:get': invoke('store:get'),
  'store:set': invoke('store:set'),
  onScanProgress: (cb: (p: ScanProgress) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, p: ScanProgress): void => cb(p)
    ipcRenderer.on('project:scanProgress', listener)
    return () => ipcRenderer.removeListener('project:scanProgress', listener)
  },
  onOpenFolder: (cb: (path: string) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, path: string): void => cb(path)
    ipcRenderer.on('project:openFolder', listener)
    return () => ipcRenderer.removeListener('project:openFolder', listener)
  }
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.api = api
}
