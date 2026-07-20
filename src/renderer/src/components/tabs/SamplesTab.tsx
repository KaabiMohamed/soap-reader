import { useCallback, useEffect, useState } from 'react'
import { useAppState } from '../../state/project'
import { XmlViewer } from '../XmlViewer'

export function SamplesTab(): React.JSX.Element {
  const { selection, project } = useAppState()
  const [soapVersion, setSoapVersion] = useState<'1.1' | '1.2'>('1.1')
  const [request, setRequest] = useState('')
  const [response, setResponse] = useState('')
  const [copied, setCopied] = useState<'request' | 'response' | null>(null)

  const { serviceKey, port, operation } = selection

  const regenerate = useCallback(async () => {
    if (!serviceKey || !port || !operation) return
    const [req, res] = await Promise.all([
      window.api['sample:generate']({ serviceKey, port, operation, direction: 'request', soapVersion }),
      window.api['sample:generate']({ serviceKey, port, operation, direction: 'response', soapVersion })
    ])
    setRequest(req.xml)
    setResponse(res.xml)
  }, [serviceKey, port, operation, soapVersion])

  useEffect(() => {
    void regenerate()
  }, [regenerate])

  if (!project || selection.kind !== 'operation') {
    return <p className="dim">Select an operation to see sample messages.</p>
  }

  const copy = async (text: string, which: 'request' | 'response'): Promise<void> => {
    await navigator.clipboard.writeText(text)
    setCopied(which)
    setTimeout(() => setCopied(null), 1500)
  }

  return (
    <div className="samples-tab">
      <div className="samples-toolbar">
        <label>
          SOAP version{' '}
          <select
            value={soapVersion}
            onChange={(e) => setSoapVersion(e.target.value as '1.1' | '1.2')}
          >
            <option value="1.1">1.1</option>
            <option value="1.2">1.2</option>
          </select>
        </label>
        <button className="btn" onClick={regenerate}>
          Regenerate
        </button>
      </div>
      <div className="samples-panes">
        <section>
          <div className="samples-pane-header">
            <h3>Request</h3>
            <button className="btn" onClick={() => copy(request, 'request')}>
              {copied === 'request' ? 'Copied ✓' : 'Copy'}
            </button>
          </div>
          <XmlViewer xml={request} />
        </section>
        <section>
          <div className="samples-pane-header">
            <h3>Response</h3>
            <button className="btn" onClick={() => copy(response, 'response')}>
              {copied === 'response' ? 'Copied ✓' : 'Copy'}
            </button>
          </div>
          <XmlViewer xml={response} />
        </section>
      </div>
    </div>
  )
}
