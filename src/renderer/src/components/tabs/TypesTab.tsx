import { useMemo, useState } from 'react'
import { useAppState } from '../../state/project'
import { TypeExplorer } from '../TypeExplorer'

export function TypesTab(): React.JSX.Element {
  const { project, selection } = useAppState()
  const [filter, setFilter] = useState('')
  const [selected, setSelected] = useState<string | null>(
    selection.kind === 'type' ? (selection.typeKey ?? null) : null
  )

  const entries = useMemo(() => {
    if (!project) return []
    let keys = Object.entries(project.types)
    // Scope to the selected file's declarations when a file is selected.
    if (selection.kind === 'file' && selection.fileId) {
      keys = keys.filter(([, def]) => def.declaredIn === selection.fileId)
    }
    const f = filter.toLowerCase()
    if (f) keys = keys.filter(([key]) => key.toLowerCase().includes(f))
    return keys.sort(([a], [b]) => a.localeCompare(b))
  }, [project, selection, filter])

  if (!project) return <></>

  return (
    <div className="types-tab">
      <div className="types-list">
        <input
          className="sidebar-filter"
          type="search"
          placeholder="Filter types…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <ul>
          {entries.map(([key, def]) => (
            <li key={key}>
              <button
                className={key === selected ? 'tree-item selected' : 'tree-item'}
                onClick={() => setSelected(key)}
                title={key}
              >
                <span className={`type-kind-badge ${def.kind}`}>
                  {def.kind === 'complex' ? 'CT' : def.kind === 'simple' ? 'ST' : 'EL'}
                </span>{' '}
                {def.name.local}
              </button>
            </li>
          ))}
        </ul>
        {entries.length === 0 && <p className="dim">No types.</p>}
      </div>
      <div className="types-detail">
        {selected ? (
          <TypeExplorer project={project} typeKey={selected} onNavigate={setSelected} />
        ) : (
          <p className="dim">Select a type.</p>
        )}
      </div>
    </div>
  )
}
