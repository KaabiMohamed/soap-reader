/**
 * Minimal JSON settings store in the app's userData directory.
 * (electron-store 11 is ESM-only and clashes with the CJS main bundle.)
 */
import { app } from 'electron'
import * as fs from 'node:fs'
import * as path from 'node:path'
import type { StoreData } from '../shared/ipc-contract'

const DEFAULTS: StoreData = {
  recentProjects: [],
  endpointOverrides: {},
  invokePrefs: { allowSelfSigned: false, timeoutMs: 30_000 }
}

function storeFile(): string {
  return path.join(app.getPath('userData'), 'settings.json')
}

let cache: StoreData | null = null

function load(): StoreData {
  if (cache) return cache
  try {
    const data = JSON.parse(fs.readFileSync(storeFile(), 'utf8'))
    cache = { ...DEFAULTS, ...data }
  } catch {
    cache = { ...DEFAULTS }
  }
  return cache!
}

function save(): void {
  try {
    fs.mkdirSync(path.dirname(storeFile()), { recursive: true })
    fs.writeFileSync(storeFile(), JSON.stringify(cache, null, 2))
  } catch (err) {
    console.error('Failed to save settings:', err)
  }
}

export function getStoreData(): StoreData {
  return load()
}

export function setStoreData(patch: Partial<StoreData>): void {
  cache = { ...load(), ...patch }
  save()
}

const MAX_RECENT = 10

export function rememberProject(projectPath: string): void {
  const data = load()
  const recent = data.recentProjects.filter((p) => p.path !== projectPath)
  recent.unshift({ path: projectPath, lastOpened: new Date().toISOString() })
  cache = { ...data, recentProjects: recent.slice(0, MAX_RECENT) }
  save()
}
