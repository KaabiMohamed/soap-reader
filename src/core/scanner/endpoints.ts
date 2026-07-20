/**
 * Heuristic discovery of SOAP endpoint URLs in config files.
 */
import type { EndpointRef } from '../../shared/model'
import { lineAt, lineIndex, type RefScanContext } from './source-refs'

const URL_RE = /https?:\/\/[^\s"'<>,;)]+/g

/** Signals that a URL is SOAP-ish by its path. */
const SOAPISH_PATH_RE = /\/ws\b|\/services?\b|\/soap\b|\?wsdl\b|\.asmx\b|\.svc\b/i

/** Signals that a config key refers to a service address. */
const KEYISH_RE = /(?:endpoint|wsdl|soap|service)[._-]?(?:url|uri|address|location)?/i

/** `.properties`-style lines: key = value */
const PROPERTY_RE = /^([\w.\-]*(?:url|endpoint|address|wsdl|uri)[\w.\-]*)\s*[=:]\s*(\S+)\s*$/gim

/** XML config attributes commonly holding endpoints (Spring/CXF/WCF). */
const XML_ATTR_RE = /\b(address|wsdlLocation|location)\s*=\s*"(https?:\/\/[^"]+)"/g

export function scanConfigFile(
  file: string,
  text: string,
  ext: string,
  ctx: RefScanContext
): EndpointRef[] {
  const refs: EndpointRef[] = []
  const lines = lineIndex(text)
  const seen = new Set<string>()

  const push = (
    url: string,
    offset: number,
    propertyKey: string | undefined,
    confidence: EndpointRef['confidence']
  ): void => {
    const cleaned = url.replace(/[.,;]+$/, '')
    const line = lineAt(lines, offset)
    const dedupe = `${line}:${cleaned}`
    if (seen.has(dedupe)) return
    seen.add(dedupe)
    refs.push({
      file,
      line,
      url: cleaned,
      propertyKey,
      serviceKey: tieToService(cleaned, propertyKey, text, ctx),
      confidence
    })
  }

  // Keyed properties (properties/yaml/toml-ish "key: value" lines).
  if (ext === '.properties' || ext === '.yml' || ext === '.yaml' || ext === '.toml' || ext === '.conf') {
    PROPERTY_RE.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = PROPERTY_RE.exec(text)) !== null) {
      const [, key, value] = m
      if (/^https?:\/\//i.test(value)) {
        push(value, m.index, key, 'high')
      }
    }
  }

  // XML endpoint attributes.
  if (ext === '.xml' || ext === '.config') {
    XML_ATTR_RE.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = XML_ATTR_RE.exec(text)) !== null) {
      push(m[2], m.index, m[1], 'high')
    }
  }

  // Generic URL sweep: keep only SOAP-ish URLs or ones near a SOAP-ish key.
  URL_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = URL_RE.exec(text)) !== null) {
    const url = m[0]
    if (SOAPISH_PATH_RE.test(url)) {
      push(url, m.index, undefined, 'medium')
    } else {
      // Look back a short window for a SOAP-ish key on the same line.
      const lineStart = text.lastIndexOf('\n', m.index) + 1
      const prefix = text.slice(lineStart, m.index)
      if (KEYISH_RE.test(prefix)) push(url, m.index, undefined, 'low')
    }
  }

  return refs
}

/** Tie an endpoint to a service when the file/key mentions its name. */
function tieToService(
  url: string,
  propertyKey: string | undefined,
  text: string,
  ctx: RefScanContext
): string | undefined {
  const normalize = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '')
  for (const svc of ctx.services) {
    const svcNorm = normalize(svc.name)
    // "CalculatorService" also matches keys like "calculator.endpoint.url".
    const svcShort = normalize(svc.name.replace(/Service$/i, ''))
    if (propertyKey) {
      const keyNorm = normalize(propertyKey)
      if (keyNorm.includes(svcNorm) || (svcShort.length >= 4 && keyNorm.includes(svcShort))) {
        return svc.key
      }
    }
    if (normalize(url).includes(svcShort) && svcShort.length >= 4) return svc.key
    if (text.includes(svc.namespace)) return svc.key
  }
  return undefined
}
