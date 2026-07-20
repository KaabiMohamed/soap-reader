/**
 * Recursive directory walk with standard build/VCS dirs ignored.
 */
import * as fs from 'node:fs'
import * as path from 'node:path'

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  '.svn',
  '.hg',
  'target',
  'build',
  'dist',
  'out',
  'bin',
  'obj',
  '.idea',
  '.vscode',
  '.gradle',
  'vendor',
  '__pycache__',
  'coverage'
])

export interface WalkResult {
  /** All regular files found (absolute paths). */
  files: string[]
  dirsSkipped: number
}

export function walkDir(rootDir: string): WalkResult {
  const files: string[] = []
  let dirsSkipped = 0
  const stack = [rootDir]

  while (stack.length > 0) {
    const dir = stack.pop()!
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      // Symlinks are not followed (loop safety).
      if (entry.isSymbolicLink()) continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name)) {
          dirsSkipped++
        } else {
          stack.push(full)
        }
      } else if (entry.isFile()) {
        files.push(full)
      }
    }
  }
  return { files, dirsSkipped }
}
