/**
 * Portable CLI entry point:
 *   soap-viewer [project-dir] [--port N] [--no-open] [--host H]
 * Starts the local server, opens the browser, and keeps running until Ctrl-C.
 */
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { startServer } from './server'

interface Args {
  rootDir: string | null
  port: number
  host: string
  open: boolean
}

function parseArgs(argv: string[]): Args {
  const args: Args = { rootDir: null, port: 0, host: '127.0.0.1', open: true }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--port' || a === '-p') args.port = parseInt(argv[++i], 10) || 0
    else if (a === '--host') args.host = argv[++i]
    else if (a === '--no-open') args.open = false
    else if (a === '--help' || a === '-h') {
      printHelp()
      process.exit(0)
    } else if (!a.startsWith('-') && args.rootDir === null) {
      args.rootDir = path.resolve(a)
    }
  }
  return args
}

function printHelp(): void {
  console.log(`soap-viewer — scan a project's SOAP surface in your browser

Usage:
  soap-viewer [project-dir] [options]

Options:
  -p, --port <n>   Port to listen on (default: random free port)
      --host <h>   Host to bind (default: 127.0.0.1)
      --no-open    Don't open the browser automatically
  -h, --help       Show this help

Examples:
  soap-viewer .                 Scan the current directory
  soap-viewer ~/work/my-service --port 4000`)
}

function openBrowser(url: string): void {
  const cmd =
    process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start' : 'xdg-open'
  try {
    spawn(cmd, [url], { stdio: 'ignore', detached: true, shell: process.platform === 'win32' }).unref()
  } catch {
    // Ignore — the URL is printed anyway.
  }
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2))
  // Static assets sit next to this bundled file, under ./public.
  const here = path.dirname(fileURLToPath(import.meta.url))
  const staticDir = path.join(here, 'public')

  const { url } = await startServer({
    staticDir,
    rootDir: args.rootDir,
    port: args.port,
    host: args.host
  })

  console.log(`\n  soap-viewer running at ${url}`)
  if (args.rootDir) console.log(`  scanning ${args.rootDir}`)
  console.log(`\n  Press Ctrl-C to stop.\n`)
  if (args.open) openBrowser(url)
}

void main()
