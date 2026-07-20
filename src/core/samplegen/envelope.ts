/**
 * Wraps a message payload in a SOAP 1.1 / 1.2 envelope, optionally with a
 * WS-Security UsernameToken (PasswordText) header.
 */

const SOAP11_NS = 'http://schemas.xmlsoap.org/soap/envelope/'
const SOAP12_NS = 'http://www.w3.org/2003/05/soap-envelope'
const WSSE_NS =
  'http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd'

export interface EnvelopeOptions {
  soapVersion: '1.1' | '1.2'
  wss?: { username: string; password: string }
}

export function buildEnvelope(payload: string, opts: EnvelopeOptions): string {
  const ns = opts.soapVersion === '1.2' ? SOAP12_NS : SOAP11_NS
  const header = opts.wss ? wssHeader(opts.wss) : ''
  const indented = payload
    .split('\n')
    .map((l) => (l ? `      ${l}` : l))
    .join('\n')

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<soapenv:Envelope xmlns:soapenv="${ns}">`,
    header ? `   <soapenv:Header>\n${header}\n   </soapenv:Header>` : '   <soapenv:Header/>',
    '   <soapenv:Body>',
    indented,
    '   </soapenv:Body>',
    '</soapenv:Envelope>'
  ].join('\n')
}

function wssHeader(wss: { username: string; password: string }): string {
  return [
    `      <wsse:Security xmlns:wsse="${WSSE_NS}" soapenv:mustUnderstand="1">`,
    '         <wsse:UsernameToken>',
    `            <wsse:Username>${escapeXml(wss.username)}</wsse:Username>`,
    `            <wsse:Password Type="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-username-token-profile-1.0#PasswordText">${escapeXml(wss.password)}</wsse:Password>`,
    '         </wsse:UsernameToken>',
    '      </wsse:Security>'
  ].join('\n')
}

export function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}
