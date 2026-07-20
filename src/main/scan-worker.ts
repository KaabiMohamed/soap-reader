/**
 * worker_threads entry: runs the scan off the main process so large projects
 * don't block the UI. Posts progress messages, then the final project.
 */
import { parentPort, workerData } from 'node:worker_threads'
import { scanProject } from '../core/scanner/scan'

const { rootDir } = workerData as { rootDir: string }

try {
  const project = scanProject(rootDir, (progress) => {
    parentPort!.postMessage({ type: 'progress', progress })
  })
  parentPort!.postMessage({ type: 'done', project })
} catch (err) {
  parentPort!.postMessage({
    type: 'error',
    message: err instanceof Error ? err.message : String(err)
  })
}
