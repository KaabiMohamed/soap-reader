/**
 * Sends SOAP requests from the main process (no CORS restrictions).
 * Errors are returned as values — never thrown across IPC.
 */
import { Agent, fetch } from 'undici'
import type { InvokeRequest, InvokeResult } from '../../shared/ipc-contract'
import { parseXml, isElement, NS } from '../parser/xml-util'
import type { Element } from '@xmldom/xmldom'

const SOAP11_ENV = 'http://schemas.xmlsoap.org/soap/envelope/'
const SOAP12_ENV = 'http://www.w3.org/2003/05/soap-envelope'
const WSSE_NS =
  'http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd'

export async function invokeSoap(req: InvokeRequest): Promise<InvokeResult> {
  const headers: Record<string, string> = {
    'Content-Type':
      req.soapVersion === '1.2'
        ? `application/soap+xml; charset=utf-8${req.soapAction ? `; action="${req.soapAction}"` : ''}`
        : 'text/xml; charset=utf-8',
    ...req.extraHeaders
  }
  if (req.soapVersion === '1.1') {
    headers['SOAPAction'] = `"${req.soapAction ?? ''}"`
  }

  const body = req.wss ? injectWss(req.body, req.wss) : req.body

  const dispatcher = new Agent({
    connect: { rejectUnauthorized: !req.allowSelfSigned }
  })

  const started = performance.now()
  try {
    const response = await fetch(req.url, {
      method: 'POST',
      headers,
      body,
      dispatcher,
      signal: AbortSignal.timeout(req.timeoutMs)
    })
    const rawBody = await response.text()
    const timeMs = Math.round(performance.now() - started)

    const responseHeaders: Record<string, string> = {}
    response.headers.forEach((value, key) => {
      responseHeaders[key] = value
    })

    return {
      status: response.status,
      statusText: response.statusText,
      timeMs,
      headers: responseHeaders,
      rawBody,
      prettyBody: prettyPrintXml(rawBody),
      fault: detectFault(rawBody)
    }
  } catch (err) {
    const timeMs = Math.round(performance.now() - started)
    const message =
      err instanceof Error
        ? err.name === 'TimeoutError'
          ? `Request timed out after ${req.timeoutMs} ms`
          : (err.cause instanceof Error ? `${err.message}: ${err.cause.message}` : err.message)
        : String(err)
    return {
      status: 0,
      statusText: '',
      timeMs,
      headers: {},
      rawBody: '',
      error: message
    }
  } finally {
    void dispatcher.close().catch(() => {})
  }
}

/** Insert a WS-Security UsernameToken into the envelope's Header. */
export function injectWss(body: string, wss: { username: string; password: string }): string {
  const esc = (s: string): string =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  const token =
    `<wsse:Security xmlns:wsse="${WSSE_NS}">` +
    `<wsse:UsernameToken><wsse:Username>${esc(wss.username)}</wsse:Username>` +
    `<wsse:Password Type="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-username-token-profile-1.0#PasswordText">${esc(wss.password)}</wsse:Password>` +
    `</wsse:UsernameToken></wsse:Security>`

  // Already has a Security header → leave the body untouched.
  if (/<[\w.-]+:Security[\s>]/.test(body)) return body

  const selfClosing = /<([\w.-]+):Header\s*\/>/
  if (selfClosing.test(body)) {
    return body.replace(selfClosing, (_m, prefix) => `<${prefix}:Header>${token}</${prefix}:Header>`)
  }
  const open = /<([\w.-]+):Header\s*>/
  if (open.test(body)) {
    return body.replace(open, (m) => `${m}${token}`)
  }
  // No Header at all → add one right after the Envelope open tag.
  return body.replace(/(<([\w.-]+):Envelope[^>]*>)/, (_m, tag, prefix) => `${tag}<${prefix}:Header>${token}</${prefix}:Header>`)
}

/** Detect a SOAP 1.1 or 1.2 Fault in a response body. */
export function detectFault(xml: string): { code: string; string: string } | undefined {
  if (!xml.includes('Fault')) return undefined
  const { doc } = parseXml(xml)
  const root = doc?.documentElement
  if (!root) return undefined

  const fault = findFirst(root, (el) =>
    el.localName === 'Fault' && (el.namespaceURI === SOAP11_ENV || el.namespaceURI === SOAP12_ENV)
  )
  if (!fault) return undefined

  if (fault.namespaceURI === SOAP11_ENV) {
    const code = textOf(findFirst(fault, (el) => el.localName === 'faultcode'))
    const str = textOf(findFirst(fault, (el) => el.localName === 'faultstring'))
    return { code, string: str }
  }
  const value = textOf(
    findFirst(fault, (el) => el.localName === 'Value' && el.parentNode !== null && isElement(el.parentNode) && el.parentNode.localName === 'Code')
  )
  const reason = textOf(findFirst(fault, (el) => el.localName === 'Text'))
  return { code: value, string: reason }
}

function findFirst(el: Element, pred: (el: Element) => boolean): Element | undefined {
  if (pred(el)) return el
  for (let i = 0; i < el.childNodes.length; i++) {
    const child = el.childNodes[i]
    if (isElement(child)) {
      const found = findFirst(child, pred)
      if (found) return found
    }
  }
  return undefined
}

function textOf(el: Element | undefined): string {
  return el?.textContent?.trim() ?? ''
}

/** Re-indent an XML string; undefined when it does not parse. */
export function prettyPrintXml(xml: string): string | undefined {
  const { doc, errors } = parseXml(xml)
  if (!doc?.documentElement || errors.length > 0) return undefined
  const lines: string[] = []
  serialize(doc.documentElement, 0, lines)
  return lines.join('\n')
}

function serialize(el: Element, depth: number, lines: string[]): void {
  const pad = '  '.repeat(depth)
  const attrs: string[] = []
  for (let i = 0; i < el.attributes.length; i++) {
    const a = el.attributes[i]
    attrs.push(` ${a.name}="${a.value}"`)
  }
  const tag = el.tagName
  const open = `${pad}<${tag}${attrs.join('')}`

  const childEls: Element[] = []
  let text = ''
  for (let i = 0; i < el.childNodes.length; i++) {
    const child = el.childNodes[i]
    if (isElement(child)) childEls.push(child)
    else if (child.nodeType === 3) text += child.nodeValue ?? ''
  }
  text = text.trim()

  if (childEls.length === 0 && !text) {
    lines.push(`${open}/>`)
    return
  }
  if (childEls.length === 0) {
    lines.push(`${open}>${escapeText(text)}</${tag}>`)
    return
  }
  lines.push(`${open}>`)
  for (const child of childEls) serialize(child, depth + 1, lines)
  lines.push(`${pad}</${tag}>`)
}

function escapeText(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

// Re-export for tests.
export { NS }
