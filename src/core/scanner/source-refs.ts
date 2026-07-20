/**
 * Heuristic scan of source files for references to discovered SOAP services.
 */
import type { SourceRef } from '../../shared/model'

export interface ServiceInfo {
  /** `{ns}local` */
  key: string
  name: string
  namespace: string
}

export interface RefScanContext {
  services: ServiceInfo[]
  /** Basenames of discovered wsdl files, e.g. "calculator.wsdl". */
  wsdlBasenames: string[]
}

interface Pattern {
  re: RegExp
  kind: SourceRef['kind']
  confidence: SourceRef['confidence']
}

const JAVA_PATTERNS: Pattern[] = [
  { re: /@WebServiceClient\s*\(([^)]*)\)/gs, kind: 'annotation', confidence: 'high' },
  { re: /@WebService\s*\(([^)]*)\)/gs, kind: 'annotation', confidence: 'high' },
  { re: /@WebService\b(?!Client|Ref)(?!\s*\()/g, kind: 'annotation', confidence: 'medium' },
  { re: /@WebMethod\b/g, kind: 'annotation', confidence: 'medium' },
  { re: /@WebServiceRef\b/g, kind: 'annotation', confidence: 'medium' },
  { re: /@SOAPBinding\b/g, kind: 'annotation', confidence: 'medium' },
  { re: /extends\s+(?:javax|jakarta)\.xml\.ws\.Service\b/g, kind: 'stub-class', confidence: 'high' }
]

const CSHARP_PATTERNS: Pattern[] = [
  { re: /\[ServiceContract[^\]]*\]/g, kind: 'annotation', confidence: 'high' },
  { re: /\[OperationContract[^\]]*\]/g, kind: 'annotation', confidence: 'medium' },
  { re: /\[System\.Web\.Services\.WebServiceBinding[^\]]*\]/g, kind: 'annotation', confidence: 'high' },
  { re: /\[WebServiceBinding[^\]]*\]/g, kind: 'annotation', confidence: 'high' },
  {
    re: /:\s*(?:System\.ServiceModel\.)?ClientBase</g,
    kind: 'stub-class',
    confidence: 'high'
  },
  { re: /:\s*(?:System\.Web\.Services\.Protocols\.)?SoapHttpClientProtocol\b/g, kind: 'stub-class', confidence: 'high' }
]

/** Generic service-name literal matching: skip short/common names to limit noise. */
const NAME_STOPLIST = new Set(['Service', 'Client', 'Port', 'Binding', 'Request', 'Response'])

export function scanSourceFile(
  file: string,
  text: string,
  ext: string,
  ctx: RefScanContext
): SourceRef[] {
  const refs: SourceRef[] = []
  const lang: SourceRef['lang'] =
    ext === '.cs' ? 'csharp' : ext === '.java' || ext === '.kt' || ext === '.scala' ? 'java' : 'other'
  const patterns = lang === 'csharp' ? CSHARP_PATTERNS : lang === 'java' ? JAVA_PATTERNS : []
  const lines = lineIndex(text)

  for (const { re, kind, confidence } of patterns) {
    re.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = re.exec(text)) !== null) {
      const params = m[1] ?? ''
      refs.push({
        file,
        line: lineAt(lines, m.index),
        lang,
        kind,
        matchedText: truncate(m[0]),
        serviceKey: tieByParams(params, ctx),
        confidence
      })
    }
  }

  // WSDL filename literals.
  for (const basename of ctx.wsdlBasenames) {
    let idx = -1
    while ((idx = text.indexOf(basename, idx + 1)) !== -1) {
      refs.push({
        file,
        line: lineAt(lines, idx),
        lang,
        kind: 'wsdl-filename',
        matchedText: basename,
        confidence: 'medium'
      })
    }
  }

  // Service-name literals (only when not already tied via annotation params).
  for (const svc of ctx.services) {
    if (svc.name.length < 5 || NAME_STOPLIST.has(svc.name)) continue
    const re = new RegExp(`\\b${escapeRe(svc.name)}\\b`, 'g')
    let m: RegExpExecArray | null
    while ((m = re.exec(text)) !== null) {
      const line = lineAt(lines, m.index)
      if (refs.some((r) => r.line === line && r.serviceKey === svc.key)) continue
      refs.push({
        file,
        line,
        lang,
        kind: 'service-name',
        matchedText: svc.name,
        serviceKey: svc.key,
        confidence: 'low'
      })
    }
  }

  return refs
}

/** Tie an annotation parameter list to a known service by name / namespace. */
function tieByParams(params: string, ctx: RefScanContext): string | undefined {
  if (!params) return undefined
  const tn = /targetNamespace\s*=\s*"([^"]+)"/.exec(params)?.[1]
  const name =
    /serviceName\s*=\s*"([^"]+)"/.exec(params)?.[1] ?? /name\s*=\s*"([^"]+)"/.exec(params)?.[1]
  // Prefer the exact combination, then namespace, then name.
  if (tn && name) {
    const exact = ctx.services.find((s) => s.namespace === tn && s.name === name)
    if (exact) return exact.key
  }
  if (tn) {
    const byNs = ctx.services.find((s) => s.namespace === tn)
    if (byNs) return byNs.key
  }
  if (name) {
    const byName = ctx.services.find((s) => s.name === name)
    if (byName) return byName.key
  }
  return undefined
}

function truncate(s: string): string {
  const flat = s.replace(/\s+/g, ' ').trim()
  return flat.length > 120 ? flat.slice(0, 117) + '…' : flat
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Byte offsets of line starts, for offset → line-number lookups. */
export function lineIndex(text: string): number[] {
  const starts = [0]
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\n') starts.push(i + 1)
  }
  return starts
}

export function lineAt(starts: number[], offset: number): number {
  let lo = 0
  let hi = starts.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (starts[mid] <= offset) lo = mid
    else hi = mid - 1
  }
  return lo + 1
}
