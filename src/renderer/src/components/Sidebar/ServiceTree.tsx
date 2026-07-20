import { useAppDispatch, useAppState } from '../../state/project'
import { qnameKey } from '../../../../shared/model'

export function ServiceTree({ filter }: { filter: string }): React.JSX.Element {
  const { project, selection } = useAppState()
  const dispatch = useAppDispatch()

  if (!project) return <></>
  const f = filter.toLowerCase()
  const services = project.services.filter(
    (s) =>
      !f ||
      s.name.local.toLowerCase().includes(f) ||
      s.ports.some(
        (p) =>
          p.name.toLowerCase().includes(f) ||
          p.operations.some((o) => o.name.toLowerCase().includes(f))
      )
  )

  if (services.length === 0) {
    return <div className="tree-empty">{f ? 'No matches.' : 'No SOAP services found.'}</div>
  }

  return (
    <ul className="tree">
      {services.map((svc) => {
        const key = qnameKey(svc.name)
        return (
          <li key={key}>
            <button
              className={
                selection.kind === 'service' && selection.serviceKey === key
                  ? 'tree-item service selected'
                  : 'tree-item service'
              }
              onClick={() => dispatch({ type: 'select', selection: { kind: 'service', serviceKey: key } })}
              title={svc.name.ns}
            >
              {svc.name.local}
            </button>
            <ul>
              {svc.ports.map((port) => (
                <li key={port.name}>
                  <button
                    className={
                      selection.kind === 'port' &&
                      selection.serviceKey === key &&
                      selection.port === port.name
                        ? 'tree-item port selected'
                        : 'tree-item port'
                    }
                    onClick={() =>
                      dispatch({
                        type: 'select',
                        selection: { kind: 'port', serviceKey: key, port: port.name }
                      })
                    }
                  >
                    {port.name} <span className="badge">SOAP {port.soapVersion}</span>
                  </button>
                  <ul>
                    {port.operations.map((op) => (
                      <li key={op.name}>
                        <button
                          className={
                            selection.kind === 'operation' &&
                            selection.serviceKey === key &&
                            selection.port === port.name &&
                            selection.operation === op.name
                              ? 'tree-item operation selected'
                              : 'tree-item operation'
                          }
                          onClick={() =>
                            dispatch({
                              type: 'select',
                              selection: {
                                kind: 'operation',
                                serviceKey: key,
                                port: port.name,
                                operation: op.name
                              }
                            })
                          }
                        >
                          {op.name}
                        </button>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </li>
        )
      })}
    </ul>
  )
}
