/**
 * Full project scan: walk → classify → parse WSDL/XSD graph → ref/endpoint scan.
 * Pure Node; runs inside a worker thread in the app.
 */
import * as fs from 'node:fs'
import * as path from 'node:path'
import type { Project } from '../../shared/model'
import { qnameKey } from '../../shared/model'
import type { ScanProgress } from '../../shared/ipc-contract'
import { resolveProject } from '../parser/resolver'
import { walkDir } from './walk'
import { classifyFiles } from './detect'
import { scanSourceFile, type RefScanContext } from './source-refs'
import { scanConfigFile } from './endpoints'

const SOURCE_EXTS = new Set(['.java', '.kt', '.scala', '.cs'])

export function scanProject(
  rootDir: string,
  onProgress: (p: ScanProgress) => void = () => {}
): Project {
  const started = Date.now()

  onProgress({ phase: 'walking', filesDone: 0, total: 0 })
  const { files } = walkDir(rootDir)
  const classified = classifyFiles(files)

  onProgress({ phase: 'parsing', filesDone: 0, total: classified.wsdlXsd.length })
  const parsed = resolveProject(classified.wsdlXsd)
  onProgress({
    phase: 'parsing',
    filesDone: classified.wsdlXsd.length,
    total: classified.wsdlXsd.length
  })

  const ctx: RefScanContext = {
    services: parsed.services.map((s) => ({
      key: qnameKey(s.name),
      name: s.name.local,
      namespace: s.name.ns
    })),
    wsdlBasenames: [
      ...new Set(
        Object.values(parsed.files)
          .filter((f) => f.kind === 'wsdl')
          .map((f) => path.basename(f.path))
      )
    ]
  }

  const project: Project = {
    rootDir,
    scannedAt: new Date().toISOString(),
    files: parsed.files,
    services: parsed.services,
    types: parsed.types,
    graph: parsed.graph,
    sourceRefs: [],
    endpoints: [],
    problems: parsed.problems,
    stats: { filesWalked: files.length, filesScanned: 0, durationMs: 0 }
  }

  // Ref/endpoint scan only makes sense when the project has SOAP artifacts.
  const candidates = classified.wsdlXsd.length > 0 ? classified.refCandidates : []
  const total = candidates.length
  candidates.forEach(({ file, ext }, i) => {
    if (i % 25 === 0) {
      onProgress({ phase: 'scanning-refs', filesDone: i, total, currentFile: file })
    }
    let text: string
    try {
      text = fs.readFileSync(file, 'utf8')
    } catch {
      return
    }
    project.stats.filesScanned++
    if (SOURCE_EXTS.has(ext)) {
      project.sourceRefs.push(...scanSourceFile(file, text, ext, ctx))
    } else {
      project.endpoints.push(...scanConfigFile(file, text, ext, ctx))
    }
  })

  project.stats.durationMs = Date.now() - started
  onProgress({ phase: 'done', filesDone: total, total })
  return project
}
