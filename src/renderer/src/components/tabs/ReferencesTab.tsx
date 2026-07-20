import { useMemo } from 'react'
import { useAppState } from '../../state/project'
import { parseQnameKey } from '../../../../shared/model'

export function ReferencesTab(): React.JSX.Element {
  const { project, selection } = useAppState()

  const scopeKey = selection.kind !== 'file' ? selection.serviceKey : undefined

  const { refs, endpoints, unassigned } = useMemo(() => {
    if (!project) return { refs: [], endpoints: [], unassigned: [] }
    const refs = scopeKey
      ? project.sourceRefs.filter((r) => r.serviceKey === scopeKey)
      : project.sourceRefs
    const endpoints = scopeKey
      ? project.endpoints.filter((e) => e.serviceKey === scopeKey)
      : project.endpoints.filter((e) => e.serviceKey)
    const unassigned = scopeKey ? [] : project.endpoints.filter((e) => !e.serviceKey)
    return { refs, endpoints, unassigned }
  }, [project, scopeKey])

  if (!project) return <></>
  const rel = (p: string): string =>
    p.startsWith(project.rootDir) ? p.slice(project.rootDir.length + 1) : p

  return (
    <div className="overview">
      {scopeKey && <p className="dim">Scoped to {parseQnameKey(scopeKey).local}</p>}

      <h3>Endpoints</h3>
      {endpoints.length === 0 ? (
        <p className="dim">None discovered.</p>
      ) : (
        <table className="grid">
          <thead>
            <tr><th>URL</th><th>Service</th><th>Key</th><th>Location</th><th>Confidence</th></tr>
          </thead>
          <tbody>
            {endpoints.map((e, i) => (
              <tr key={i}>
                <td className="mono">{e.url}</td>
                <td>{e.serviceKey ? parseQnameKey(e.serviceKey).local : '—'}</td>
                <td className="mono">{e.propertyKey ?? '—'}</td>
                <td className="mono">{rel(e.file)}:{e.line}</td>
                <td>{e.confidence}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {unassigned.length > 0 && (
        <>
          <h3>Unassigned endpoints</h3>
          <table className="grid">
            <thead>
              <tr><th>URL</th><th>Key</th><th>Location</th><th>Confidence</th></tr>
            </thead>
            <tbody>
              {unassigned.map((e, i) => (
                <tr key={i}>
                  <td className="mono">{e.url}</td>
                  <td className="mono">{e.propertyKey ?? '—'}</td>
                  <td className="mono">{rel(e.file)}:{e.line}</td>
                  <td>{e.confidence}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <h3>Source references</h3>
      {refs.length === 0 ? (
        <p className="dim">None found.</p>
      ) : (
        <table className="grid">
          <thead>
            <tr><th>File</th><th>Kind</th><th>Service</th><th>Match</th><th>Confidence</th></tr>
          </thead>
          <tbody>
            {refs.map((r, i) => (
              <tr key={i}>
                <td className="mono">{rel(r.file)}:{r.line}</td>
                <td>{r.kind}</td>
                <td>{r.serviceKey ? parseQnameKey(r.serviceKey).local : '—'}</td>
                <td className="mono">{r.matchedText}</td>
                <td>{r.confidence}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
