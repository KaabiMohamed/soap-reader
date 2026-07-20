/**
 * Portable web-server mode: serves the built React UI and exposes the same
 * scan / sample / invoke logic as the Electron app — but over HTTP, so it runs
 * anywhere Node runs, with no app bundle and no Gatekeeper.
 */
import * as http from 'node:http'
import * as fs from 'node:fs'
import * as path from 'node:path'
import type { Project } from '../shared/model'
import type { StoreData } from '../shared/ipc-contract'
import { scanProject } from '../core/scanner/scan'
import { generateSample } from '../core/samplegen'
import { invokeSoap } from '../core/invoke/soap-client'

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.map': 'application/json; charset=utf-8'
}

export interface ServerOptions {
  /** Directory of built static assets (index.html, assets/…). */
  staticDir: string
  /** Optional project folder to auto-load in the UI. */
  rootDir?: string | null
  port?: number
  host?: string
}

export function startServer(opts: ServerOptions): Promise<{ server: http.Server; url: string }> {
  const host = opts.host ?? '127.0.0.1'
  const initialDir = opts.rootDir ?? null

  // Session-only state (portable mode does not persist to disk).
  let currentProject: Project | null = null
  const store: StoreData = {
    recentProjects: initialDir ? [{ path: initialDir, lastOpened: new Date().toISOString() }] : [],
    endpointOverrides: {},
    invokePrefs: { allowSelfSigned: false, timeoutMs: 30_000 }
  }

  const server = http.createServer((req, res) => {
    void handle(req, res).catch((err) => {
      res.writeHead(500, { 'content-type': 'text/plain' })
      res.end(err instanceof Error ? err.message : String(err))
    })
  })

  async function handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', `http://${host}`)
    if (req.method === 'POST' && url.pathname.startsWith('/api/')) {
      return handleApi(decodeURIComponent(url.pathname.slice(5)), req, res)
    }
    return serveStatic(url.pathname, res)
  }

  async function handleApi(
    channel: string,
    req: http.IncomingMessage,
    res: http.ServerResponse
  ): Promise<void> {
    const body = await readJson(req)
    const send = (data: unknown): void => {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify(data))
    }

    switch (channel) {
      case 'initial':
        return send({ rootDir: initialDir })
      case 'project:scan': {
        const rootDir = (body as { rootDir: string }).rootDir
        currentProject = scanProject(rootDir)
        rememberRecent(store, rootDir)
        return send(currentProject)
      }
      case 'sample:generate': {
        if (!currentProject) return send({ xml: '<!-- no project scanned -->' })
        const b = body as {
          serviceKey: string
          port: string
          operation: string
          direction: 'request' | 'response'
          soapVersion: '1.1' | '1.2'
        }
        return send(
          generateSample(currentProject, b.serviceKey, b.port, b.operation, b.direction, {
            soapVersion: b.soapVersion
          })
        )
      }
      case 'soap:invoke':
        return send(await invokeSoap(body as Parameters<typeof invokeSoap>[0]))
      case 'store:get':
        return send(store)
      case 'store:set':
        Object.assign(store, body)
        return send(undefined)
      default:
        res.writeHead(404, { 'content-type': 'text/plain' })
        res.end(`Unknown channel: ${channel}`)
    }
  }

  function serveStatic(pathname: string, res: http.ServerResponse): void {
    const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '')
    const filePath = path.join(opts.staticDir, rel)
    // Prevent path traversal outside the static root.
    if (!filePath.startsWith(path.resolve(opts.staticDir))) {
      res.writeHead(403)
      res.end('Forbidden')
      return
    }
    fs.readFile(filePath, (err, data) => {
      if (err) {
        // SPA fallback: unknown non-asset routes serve index.html.
        if (!path.extname(rel)) {
          fs.readFile(path.join(opts.staticDir, 'index.html'), (e2, html) => {
            if (e2) {
              res.writeHead(404)
              res.end('Not found')
            } else {
              res.writeHead(200, { 'content-type': MIME['.html'] })
              res.end(html)
            }
          })
          return
        }
        res.writeHead(404)
        res.end('Not found')
        return
      }
      res.writeHead(200, { 'content-type': MIME[path.extname(rel)] ?? 'application/octet-stream' })
      res.end(data)
    })
  }

  return new Promise((resolve) => {
    server.listen(opts.port ?? 0, host, () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : opts.port
      resolve({ server, url: `http://${host}:${port}` })
    })
  })
}

function rememberRecent(store: StoreData, rootDir: string): void {
  const recent = store.recentProjects.filter((p) => p.path !== rootDir)
  recent.unshift({ path: rootDir, lastOpened: new Date().toISOString() })
  store.recentProjects = recent.slice(0, 10)
}

function readJson(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let raw = ''
    req.on('data', (chunk) => (raw += chunk))
    req.on('end', () => {
      if (!raw) return resolve(null)
      try {
        resolve(JSON.parse(raw))
      } catch (err) {
        reject(err)
      }
    })
    req.on('error', reject)
  })
}
