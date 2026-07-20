import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAppState } from '../../state/project'
import type { InvokeResult } from '../../../../shared/ipc-contract'
import { XmlViewer } from '../XmlViewer'

export function InvokeTab(): React.JSX.Element {
  const { selection, project } = useAppState()
  const { serviceKey, port: portName, operation: opName } = selection

  const context = useMemo(() => {
    if (!project || !serviceKey) return null
    const svc = project.services.find(
      (s) => `{${s.name.ns}}${s.name.local}` === serviceKey
    )
    const port = svc?.ports.find((p) => p.name === portName)
    const operation = port?.operations.find((o) => o.name === opName)
    if (!svc || !port || !operation) return null
    const discovered = project.endpoints.find((e) => e.serviceKey === serviceKey)?.url
    return { svc, port, operation, discovered }
  }, [project, serviceKey, portName, opName])

  const [url, setUrl] = useState('')
  const [soapVersion, setSoapVersion] = useState<'1.1' | '1.2'>('1.1')
  const [soapAction, setSoapAction] = useState('')
  const [body, setBody] = useState('')
  const [headersText, setHeadersText] = useState('')
  const [useWss, setUseWss] = useState(false)
  const [wssUser, setWssUser] = useState('')
  const [wssPass, setWssPass] = useState('')
  const [allowSelfSigned, setAllowSelfSigned] = useState(false)
  const [timeoutMs, setTimeoutMs] = useState(30000)
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState<InvokeResult | null>(null)
  const [view, setView] = useState<'pretty' | 'raw'>('pretty')

  const overrideKey = `${serviceKey}::${portName}`

  // Seed endpoint + soapAction + sample body when the operation changes.
  useEffect(() => {
    if (!context || !serviceKey || !portName || !opName) return
    let cancelled = false
    void (async () => {
      const store = await window.api['store:get']()
      const prefs = store.invokePrefs
      const override = store.endpointOverrides[overrideKey]
      const version = context.port.soapVersion === '1.2' ? '1.2' : '1.1'
      const sample = await window.api['sample:generate']({
        serviceKey,
        port: portName,
        operation: opName,
        direction: 'request',
        soapVersion: version
      })
      if (cancelled) return
      setUrl(override ?? context.discovered ?? context.port.address ?? '')
      setSoapVersion(version)
      setSoapAction(context.operation.soapAction ?? '')
      setBody(sample.xml)
      setAllowSelfSigned(prefs.allowSelfSigned)
      setTimeoutMs(prefs.timeoutMs)
      setResult(null)
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serviceKey, portName, opName, context])

  const send = useCallback(async () => {
    if (!url) return
    setSending(true)
    setResult(null)
    // Persist the endpoint override + prefs for next time.
    const store = await window.api['store:get']()
    await window.api['store:set']({
      endpointOverrides: { ...store.endpointOverrides, [overrideKey]: url },
      invokePrefs: { allowSelfSigned, timeoutMs }
    })
    const extraHeaders: Record<string, string> = {}
    for (const line of headersText.split('\n')) {
      const idx = line.indexOf(':')
      if (idx > 0) extraHeaders[line.slice(0, idx).trim()] = line.slice(idx + 1).trim()
    }
    const res = await window.api['soap:invoke']({
      url,
      body,
      soapVersion,
      soapAction: soapAction || undefined,
      extraHeaders: Object.keys(extraHeaders).length ? extraHeaders : undefined,
      allowSelfSigned,
      timeoutMs,
      wss: useWss && wssUser ? { username: wssUser, password: wssPass } : undefined
    })
    setResult(res)
    setSending(false)
  }, [url, body, soapVersion, soapAction, headersText, allowSelfSigned, timeoutMs, useWss, wssUser, wssPass, overrideKey])

  if (!context) {
    return <p className="dim">Select an operation to invoke.</p>
  }

  return (
    <div className="invoke-tab">
      <div className="invoke-request">
        <div className="invoke-row">
          <input
            className="invoke-url"
            type="text"
            placeholder="Endpoint URL"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          <select
            value={soapVersion}
            onChange={(e) => setSoapVersion(e.target.value as '1.1' | '1.2')}
          >
            <option value="1.1">SOAP 1.1</option>
            <option value="1.2">SOAP 1.2</option>
          </select>
          <button className="btn btn-primary" onClick={send} disabled={sending || !url}>
            {sending ? 'Sending…' : 'Send'}
          </button>
        </div>

        <div className="invoke-row">
          <label className="invoke-label">SOAPAction</label>
          <input
            type="text"
            value={soapAction}
            onChange={(e) => setSoapAction(e.target.value)}
          />
          <label className="invoke-check">
            <input
              type="checkbox"
              checked={allowSelfSigned}
              onChange={(e) => setAllowSelfSigned(e.target.checked)}
            />
            Allow self-signed TLS
          </label>
          <label className="invoke-label">
            Timeout{' '}
            <input
              className="invoke-timeout"
              type="number"
              min={1000}
              step={1000}
              value={timeoutMs}
              onChange={(e) => setTimeoutMs(Number(e.target.value))}
            />{' '}
            ms
          </label>
        </div>

        <div className="invoke-row">
          <label className="invoke-check">
            <input type="checkbox" checked={useWss} onChange={(e) => setUseWss(e.target.checked)} />
            WS-Security UsernameToken
          </label>
          {useWss && (
            <>
              <input
                type="text"
                placeholder="Username"
                value={wssUser}
                onChange={(e) => setWssUser(e.target.value)}
              />
              <input
                type="password"
                placeholder="Password"
                value={wssPass}
                onChange={(e) => setWssPass(e.target.value)}
              />
            </>
          )}
        </div>

        <details className="invoke-headers">
          <summary>Extra HTTP headers</summary>
          <textarea
            placeholder={'Header-Name: value\nAnother-Header: value'}
            value={headersText}
            onChange={(e) => setHeadersText(e.target.value)}
            rows={3}
          />
        </details>

        <textarea
          className="invoke-body mono"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          spellCheck={false}
        />
      </div>

      <div className="invoke-response">
        {!result && !sending && <p className="dim">Response will appear here.</p>}
        {sending && <p className="dim">Waiting for response…</p>}
        {result && (
          <>
            <div className="invoke-status">
              {result.error ? (
                <span className="status-error">✗ {result.error}</span>
              ) : (
                <>
                  <span
                    className={
                      result.status >= 200 && result.status < 300 && !result.fault
                        ? 'status-ok'
                        : 'status-error'
                    }
                  >
                    HTTP {result.status} {result.statusText}
                  </span>
                  <span className="dim">{result.timeMs} ms</span>
                  {result.fault && (
                    <span className="status-error">
                      Fault: {result.fault.code} — {result.fault.string}
                    </span>
                  )}
                  <span className="invoke-view-toggle">
                    <button
                      className={view === 'pretty' ? 'toggle active' : 'toggle'}
                      onClick={() => setView('pretty')}
                      disabled={!result.prettyBody}
                    >
                      Pretty
                    </button>
                    <button
                      className={view === 'raw' ? 'toggle active' : 'toggle'}
                      onClick={() => setView('raw')}
                    >
                      Raw
                    </button>
                  </span>
                </>
              )}
            </div>
            {!result.error && (
              <XmlViewer
                xml={view === 'pretty' && result.prettyBody ? result.prettyBody : result.rawBody}
              />
            )}
          </>
        )}
      </div>
    </div>
  )
}
