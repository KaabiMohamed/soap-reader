import { useAppState, type Selection } from '../../state/project'
import type {
  EndpointRef,
  MessageRef,
  Operation,
  Project,
  Service,
  SourceRef
} from '../../../../shared/model'
import { parseQnameKey, qnameKey } from '../../../../shared/model'

export function OverviewTab(): React.JSX.Element {
  const { project, selection } = useAppState()
  if (!project) return <></>

  switch (selection.kind) {
    case 'service':
      return <ServiceOverview project={project} selection={selection} />
    case 'port':
    case 'operation':
      return <OperationScope project={project} selection={selection} />
    case 'file':
      return <FileOverview project={project} selection={selection} />
    default:
      return <ProjectOverview project={project} />
  }
}

function findService(project: Project, key: string | undefined): Service | undefined {
  return project.services.find((s) => qnameKey(s.name) === key)
}

function ProjectOverview({ project }: { project: Project }): React.JSX.Element {
  const wsdls = Object.values(project.files).filter((f) => f.kind === 'wsdl')
  return (
    <div className="overview">
      <h2>Project</h2>
      <table className="kv">
        <tbody>
          <tr><th>Root</th><td className="mono">{project.rootDir}</td></tr>
          <tr><th>WSDL files</th><td>{wsdls.length}</td></tr>
          <tr><th>Services</th><td>{project.services.length}</td></tr>
          <tr><th>Types</th><td>{Object.keys(project.types).length}</td></tr>
          <tr><th>Source refs</th><td>{project.sourceRefs.length}</td></tr>
          <tr><th>Endpoints found</th><td>{project.endpoints.length}</td></tr>
        </tbody>
      </table>
      {project.problems.length > 0 && (
        <>
          <h3>Problems</h3>
          <ul className="problem-list">
            {project.problems.map((p, i) => (
              <li key={i} className={p.severity}>
                <span className="mono">{p.file ?? ''}</span> {p.message}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

function ServiceOverview({
  project,
  selection
}: {
  project: Project
  selection: Selection
}): React.JSX.Element {
  const svc = findService(project, selection.serviceKey)
  if (!svc) return <p>Service not found.</p>
  const key = qnameKey(svc.name)
  const refs = project.sourceRefs.filter((r) => r.serviceKey === key)
  const endpoints = project.endpoints.filter((e) => e.serviceKey === key)

  return (
    <div className="overview">
      <h2>{svc.name.local}</h2>
      {svc.documentation && <p className="doc">{svc.documentation}</p>}
      <table className="kv">
        <tbody>
          <tr><th>Namespace</th><td className="mono">{svc.name.ns}</td></tr>
          <tr><th>Declared in</th><td className="mono">{svc.declaredIn}</td></tr>
        </tbody>
      </table>

      <h3>Ports</h3>
      <table className="grid">
        <thead>
          <tr><th>Port</th><th>SOAP</th><th>Style</th><th>Address</th><th>Operations</th></tr>
        </thead>
        <tbody>
          {svc.ports.map((p) => (
            <tr key={p.name}>
              <td>{p.name}</td>
              <td>{p.soapVersion}</td>
              <td>{p.style}</td>
              <td className="mono">{p.address ?? '—'}</td>
              <td>{p.operations.length}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <EndpointTable endpoints={endpoints} title="Discovered endpoints" />
      <SourceRefTable refs={refs} title="Source references" />
    </div>
  )
}

function OperationScope({
  project,
  selection
}: {
  project: Project
  selection: Selection
}): React.JSX.Element {
  const svc = findService(project, selection.serviceKey)
  const port = svc?.ports.find((p) => p.name === selection.port)
  if (!svc || !port) return <p>Port not found.</p>

  if (selection.kind === 'port') {
    return (
      <div className="overview">
        <h2>
          {svc.name.local} › {port.name}
        </h2>
        <table className="kv">
          <tbody>
            <tr><th>SOAP version</th><td>{port.soapVersion}</td></tr>
            <tr><th>Style</th><td>{port.style}</td></tr>
            <tr><th>Address</th><td className="mono">{port.address ?? '—'}</td></tr>
            <tr><th>Binding</th><td className="mono">{qnameKey(port.binding)}</td></tr>
          </tbody>
        </table>
        <h3>Operations</h3>
        <ul>
          {port.operations.map((o) => (
            <li key={o.name}>{o.name}</li>
          ))}
        </ul>
      </div>
    )
  }

  const op = port.operations.find((o) => o.name === selection.operation)
  if (!op) return <p>Operation not found.</p>
  return <OperationOverview project={project} op={op} serviceKey={qnameKey(svc.name)} />
}

function OperationOverview({
  project,
  op,
  serviceKey
}: {
  project: Project
  op: Operation
  serviceKey: string
}): React.JSX.Element {
  const refs = project.sourceRefs.filter((r) => r.serviceKey === serviceKey)
  const endpoints = project.endpoints.filter((e) => e.serviceKey === serviceKey)
  return (
    <div className="overview">
      <h2>{op.name}</h2>
      {op.documentation && <p className="doc">{op.documentation}</p>}
      <table className="kv">
        <tbody>
          <tr><th>SOAPAction</th><td className="mono">{op.soapAction ?? '—'}</td></tr>
        </tbody>
      </table>

      <MessageTable label="Input" msg={op.input} />
      <MessageTable label="Output" msg={op.output} />
      {op.faults.map((f, i) => (
        <MessageTable key={i} label={`Fault: ${f.message.local}`} msg={f} />
      ))}

      <EndpointTable endpoints={endpoints} title="Service endpoints" />
      <SourceRefTable refs={refs} title="Service source references" />
    </div>
  )
}

function MessageTable({ label, msg }: { label: string; msg?: MessageRef }): React.JSX.Element {
  return (
    <>
      <h3>{label}</h3>
      {!msg ? (
        <p className="dim">none</p>
      ) : (
        <table className="grid">
          <thead>
            <tr><th>Part</th><th>Element / Type</th></tr>
          </thead>
          <tbody>
            {msg.parts.map((p) => (
              <tr key={p.name}>
                <td>{p.name}</td>
                <td className="mono">
                  {p.element ? qnameKey(p.element) : p.type ? qnameKey(p.type) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  )
}

function FileOverview({
  project,
  selection
}: {
  project: Project
  selection: Selection
}): React.JSX.Element {
  const file = selection.fileId ? project.files[selection.fileId] : undefined
  if (!file) return <p>File not found.</p>
  const problems = project.problems.filter((p) => p.file === file.id)
  const edges = project.graph.edges.filter((e) => e.from === file.id || e.to === file.id)

  return (
    <div className="overview">
      <h2>{file.path.split('/').pop()}</h2>
      <table className="kv">
        <tbody>
          <tr><th>Kind</th><td>{file.kind === 'wsdl' ? `WSDL ${file.wsdlVersion}` : 'XSD'}</td></tr>
          <tr><th>Path</th><td className="mono">{file.path}</td></tr>
          <tr><th>Target namespace</th><td className="mono">{file.targetNamespace || '—'}</td></tr>
          {file.kind === 'wsdl' && (
            <tr><th>Services</th><td>{file.serviceNames.join(', ') || '—'}</td></tr>
          )}
          {file.kind === 'xsd' && (
            <tr><th>Declarations</th><td>{file.typeNames.length}</td></tr>
          )}
        </tbody>
      </table>

      {edges.length > 0 && (
        <>
          <h3>Links</h3>
          <ul>
            {edges.map((e, i) => (
              <li key={i} className={e.unresolved ? 'problem-text' : undefined}>
                <span className="mono">
                  {e.from === file.id
                    ? `→ ${e.to ?? e.location} (${e.rel}${e.unresolved ? ', unresolved' : ''})`
                    : `← ${e.from} (${e.rel})`}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      {problems.length > 0 && (
        <>
          <h3>Problems</h3>
          <ul className="problem-list">
            {problems.map((p, i) => (
              <li key={i} className={p.severity}>{p.message}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

function EndpointTable({
  endpoints,
  title
}: {
  endpoints: EndpointRef[]
  title: string
}): React.JSX.Element | null {
  if (endpoints.length === 0) return null
  return (
    <>
      <h3>{title}</h3>
      <table className="grid">
        <thead>
          <tr><th>URL</th><th>Key</th><th>File</th><th>Confidence</th></tr>
        </thead>
        <tbody>
          {endpoints.map((e, i) => (
            <tr key={i}>
              <td className="mono">{e.url}</td>
              <td className="mono">{e.propertyKey ?? '—'}</td>
              <td className="mono" title={e.file}>
                {e.file.split('/').pop()}:{e.line}
              </td>
              <td>{e.confidence}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

function SourceRefTable({
  refs,
  title
}: {
  refs: SourceRef[]
  title: string
}): React.JSX.Element | null {
  if (refs.length === 0) return null
  return (
    <>
      <h3>{title}</h3>
      <table className="grid">
        <thead>
          <tr><th>File</th><th>Kind</th><th>Match</th><th>Confidence</th></tr>
        </thead>
        <tbody>
          {refs.map((r, i) => (
            <tr key={i}>
              <td className="mono" title={r.file}>
                {r.file.split('/').pop()}:{r.line}
              </td>
              <td>{r.kind}</td>
              <td className="mono">{r.matchedText}</td>
              <td>{r.confidence}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

// Re-exported for other tabs' use.
export { parseQnameKey }
