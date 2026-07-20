import { useState } from 'react'
import { useAppState } from '../../state/project'
import { ServiceTree } from './ServiceTree'
import { FileList } from './FileList'

export function Sidebar(): React.JSX.Element {
  const { project } = useAppState()
  const [view, setView] = useState<'services' | 'files'>('services')
  const [filter, setFilter] = useState('')

  if (!project) return <aside className="sidebar" />

  return (
    <aside className="sidebar">
      <div className="sidebar-toggle">
        <button
          className={view === 'services' ? 'toggle active' : 'toggle'}
          onClick={() => setView('services')}
        >
          Services
        </button>
        <button
          className={view === 'files' ? 'toggle active' : 'toggle'}
          onClick={() => setView('files')}
        >
          Files
        </button>
      </div>
      <input
        className="sidebar-filter"
        type="search"
        placeholder="Filter…"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      <div className="sidebar-content">
        {view === 'services' ? <ServiceTree filter={filter} /> : <FileList filter={filter} />}
      </div>
    </aside>
  )
}
