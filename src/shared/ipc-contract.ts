/**
 * Single source of truth for the IPC surface between main and renderer.
 * Both `src/main/ipc.ts` and `src/preload/index.ts` are compile-checked against this.
 */
import type { Project } from './model'

export interface InvokeRequest {
  url: string
  /** Full SOAP envelope XML. */
  body: string
  soapVersion: '1.1' | '1.2'
  soapAction?: string
  extraHeaders?: Record<string, string>
  allowSelfSigned: boolean
  timeoutMs: number
  /** WS-Security UsernameToken (PasswordText). Session-only, never persisted. */
  wss?: { username: string; password: string }
}

export interface InvokeResult {
  status: number
  statusText: string
  timeMs: number
  headers: Record<string, string>
  rawBody: string
  prettyBody?: string
  fault?: { code: string; string: string }
  /** Network/transport error message; when set, other fields may be zero/empty. */
  error?: string
}

export interface SampleRequest {
  serviceKey: string
  port: string
  operation: string
  direction: 'request' | 'response'
  soapVersion: '1.1' | '1.2'
}

export interface ScanProgress {
  phase: 'walking' | 'parsing' | 'scanning-refs' | 'done'
  filesDone: number
  total: number
  currentFile?: string
}

export interface StoreData {
  recentProjects: { path: string; lastOpened: string }[]
  endpointOverrides: Record<string, string>
  invokePrefs: { allowSelfSigned: boolean; timeoutMs: number }
}

/** Channel map: request/response type per ipcMain.handle channel. */
export interface IpcApi {
  'dialog:pickFolder': { req: void; res: string | null }
  'project:scan': { req: { rootDir: string }; res: Project }
  'sample:generate': { req: SampleRequest; res: { xml: string } }
  'soap:invoke': { req: InvokeRequest; res: InvokeResult }
  'store:get': { req: void; res: StoreData }
  'store:set': { req: Partial<StoreData>; res: void }
}

export type IpcChannel = keyof IpcApi

/** Shape exposed on window.api by the preload script. */
export type RendererApi = {
  [C in IpcChannel]: (req: IpcApi[C]['req']) => Promise<IpcApi[C]['res']>
} & {
  onScanProgress: (cb: (p: ScanProgress) => void) => () => void
  /** Fired when main wants the renderer to open a folder (CLI arg / dev env). */
  onOpenFolder: (cb: (path: string) => void) => () => void
}
