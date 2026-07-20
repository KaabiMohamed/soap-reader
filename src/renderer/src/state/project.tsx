import { createContext, useContext, useReducer, type ReactNode, type Dispatch } from 'react'
import type { Project } from '../../../shared/model'
import type { ScanProgress } from '../../../shared/ipc-contract'

export interface Selection {
  kind: 'service' | 'port' | 'operation' | 'file' | 'type' | 'none'
  /** serviceKey (`{ns}local`) for service/port/operation selections. */
  serviceKey?: string
  port?: string
  operation?: string
  fileId?: string
  typeKey?: string
}

export interface AppState {
  project: Project | null
  scanning: boolean
  progress: ScanProgress | null
  selection: Selection
  scanError: string | null
}

export type Action =
  | { type: 'scan-start' }
  | { type: 'scan-progress'; progress: ScanProgress }
  | { type: 'scan-done'; project: Project }
  | { type: 'scan-error'; message: string }
  | { type: 'select'; selection: Selection }

const initialState: AppState = {
  project: null,
  scanning: false,
  progress: null,
  selection: { kind: 'none' },
  scanError: null
}

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'scan-start':
      return { ...state, scanning: true, progress: null, scanError: null }
    case 'scan-progress':
      return { ...state, progress: action.progress }
    case 'scan-done':
      return {
        ...state,
        scanning: false,
        progress: null,
        project: action.project,
        selection: { kind: 'none' }
      }
    case 'scan-error':
      return { ...state, scanning: false, progress: null, scanError: action.message }
    case 'select':
      return { ...state, selection: action.selection }
  }
}

const StateCtx = createContext<AppState>(initialState)
const DispatchCtx = createContext<Dispatch<Action>>(() => {})

export function ProjectProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [state, dispatch] = useReducer(reducer, initialState)
  return (
    <StateCtx.Provider value={state}>
      <DispatchCtx.Provider value={dispatch}>{children}</DispatchCtx.Provider>
    </StateCtx.Provider>
  )
}

export function useAppState(): AppState {
  return useContext(StateCtx)
}

export function useAppDispatch(): Dispatch<Action> {
  return useContext(DispatchCtx)
}

/** Kick off a scan of rootDir, wiring progress events into the reducer. */
export async function runScan(dispatch: Dispatch<Action>, rootDir: string): Promise<void> {
  dispatch({ type: 'scan-start' })
  const off = window.api.onScanProgress((p) => dispatch({ type: 'scan-progress', progress: p }))
  try {
    const project = await window.api['project:scan']({ rootDir })
    dispatch({ type: 'scan-done', project })
  } catch (err) {
    dispatch({ type: 'scan-error', message: err instanceof Error ? err.message : String(err) })
  } finally {
    off()
  }
}
