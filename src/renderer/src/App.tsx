import { useEffect, useState } from 'react'
import { ProjectProvider, runScan, useAppDispatch, useAppState } from './state/project'
import { Sidebar } from './components/Sidebar/Sidebar'
import { MainPane } from './components/MainPane'

function Header(): React.JSX.Element {
  const dispatch = useAppDispatch()
  const { project, scanning } = useAppState()
  const [recent, setRecent] = useState<{ path: string; lastOpened: string }[]>([])

  useEffect(() => {
    window.api['store:get']().then((s) => setRecent(s.recentProjects))
  }, [project])

  useEffect(() => window.api.onOpenFolder((path) => void runScan(dispatch, path)), [dispatch])

  const openFolder = async (): Promise<void> => {
    const path = await window.api['dialog:pickFolder']()
    if (path) await runScan(dispatch, path)
  }

  return (
    <header className="header">
      <span className="header-title">soap-viewer</span>
      <button className="btn btn-primary" onClick={openFolder} disabled={scanning}>
        Open Folder…
      </button>
      {recent.length > 0 && (
        <select
          className="recent-select"
          value=""
          disabled={scanning}
          onChange={(e) => e.target.value && runScan(dispatch, e.target.value)}
        >
          <option value="">Recent projects…</option>
          {recent.map((r) => (
            <option key={r.path} value={r.path}>
              {r.path}
            </option>
          ))}
        </select>
      )}
      {project && <span className="header-path">{project.rootDir}</span>}
    </header>
  )
}

function Footer(): React.JSX.Element | null {
  const { project, scanning, progress } = useAppState()
  if (scanning) {
    return (
      <footer className="footer">
        <span>
          Scanning{progress ? ` — ${progress.phase} (${progress.filesDone}/${progress.total})` : '…'}
        </span>
      </footer>
    )
  }
  if (!project) return null
  const problems = project.problems.length
  return (
    <footer className="footer">
      <span>
        {project.services.length} services · {Object.keys(project.files).length} files ·{' '}
        {project.stats.durationMs} ms
      </span>
      {problems > 0 && <span className="footer-problems">{problems} problems</span>}
    </footer>
  )
}

function Body(): React.JSX.Element {
  const { project, scanning, scanError } = useAppState()

  if (scanError) {
    return <div className="empty-state error">Scan failed: {scanError}</div>
  }
  if (!project && !scanning) {
    return (
      <div className="empty-state">
        <h2>No project open</h2>
        <p>Open a folder to scan it for WSDL and XSD files.</p>
      </div>
    )
  }
  if (scanning) {
    return <div className="empty-state">Scanning…</div>
  }
  return (
    <div className="body">
      <Sidebar />
      <MainPane />
    </div>
  )
}

export default function App(): React.JSX.Element {
  return (
    <ProjectProvider>
      <div className="app">
        <Header />
        <Body />
        <Footer />
      </div>
    </ProjectProvider>
  )
}
