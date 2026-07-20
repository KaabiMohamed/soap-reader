import { useAppDispatch, useAppState } from '../../state/project'

export function FileList({ filter }: { filter: string }): React.JSX.Element {
  const { project, selection } = useAppState()
  const dispatch = useAppDispatch()

  if (!project) return <></>
  const f = filter.toLowerCase()
  const files = Object.values(project.files).filter(
    (file) => !f || file.path.toLowerCase().includes(f)
  )

  if (files.length === 0) {
    return <div className="tree-empty">{f ? 'No matches.' : 'No WSDL/XSD files found.'}</div>
  }

  const problemFiles = new Set(project.problems.map((p) => p.file).filter(Boolean))
  const rel = (p: string): string =>
    p.startsWith(project.rootDir) ? p.slice(project.rootDir.length + 1) : p

  return (
    <ul className="tree">
      {files.map((file) => (
        <li key={file.id}>
          <button
            className={
              selection.kind === 'file' && selection.fileId === file.id
                ? 'tree-item file selected'
                : 'tree-item file'
            }
            onClick={() => dispatch({ type: 'select', selection: { kind: 'file', fileId: file.id } })}
            title={file.path}
          >
            <span className={`badge kind-${file.kind}`}>{file.kind}</span> {rel(file.path)}
            {problemFiles.has(file.id) && <span className="badge problem">!</span>}
          </button>
        </li>
      ))}
    </ul>
  )
}
