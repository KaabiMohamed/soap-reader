/**
 * Browser implementation of the RendererApi.
 * Used by the portable web-server build (no Electron / no IPC) — every channel
 * becomes a POST to the local server, which runs the same src/core logic.
 */
import type { IpcChannel, RendererApi, ScanProgress } from '../../shared/ipc-contract'

async function call<T>(channel: IpcChannel | 'initial', req: unknown): Promise<T> {
  const res = await fetch(`/api/${encodeURIComponent(channel)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(req ?? null)
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json() as Promise<T>
}

export function createWebApi(): RendererApi {
  return {
    'project:scan': (req) => call('project:scan', req),
    'sample:generate': (req) => call('sample:generate', req),
    'soap:invoke': (req) => call('soap:invoke', req),
    'store:get': () => call('store:get', null),
    'store:set': (req) => call('store:set', req),
    // No native dialog in the browser — ask for the path directly.
    'dialog:pickFolder': async () => {
      const input = window.prompt('Enter the absolute path of the project folder to scan:')
      return input && input.trim() ? input.trim() : null
    },
    // Scans are fast; the portable server doesn't stream progress.
    onScanProgress: (_cb: (p: ScanProgress) => void) => () => {},
    // Auto-load the folder passed on the CLI, if any.
    onOpenFolder: (cb: (path: string) => void) => {
      void call<{ rootDir: string | null }>('initial', null)
        .then((r) => {
          if (r.rootDir) cb(r.rootDir)
        })
        .catch(() => {})
      return () => {}
    }
  }
}
