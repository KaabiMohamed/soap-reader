/**
 * Generates SoapUI-style sample XML for an operation message from the parsed
 * type model. All custom — no maintained XSD→sample library exists on npm.
 */
import type {
  ComplexTypeDef,
  MessageRef,
  Operation,
  Particle,
  Port,
  Project,
  QName,
  TypeDef
} from '../../shared/model'
import { qnameKey } from '../../shared/model'

const XSD_NS = 'http://www.w3.org/2001/XMLSchema'
const MAX_DEPTH = 8

/** Placeholder sample values per XSD primitive (after resolving restriction chains). */
const PRIMITIVES: Record<string, string> = {
  string: 'string',
  normalizedString: 'string',
  token: 'token',
  int: '0',
  integer: '0',
  long: '0',
  short: '0',
  byte: '0',
  unsignedInt: '0',
  unsignedLong: '0',
  unsignedShort: '0',
  unsignedByte: '0',
  nonNegativeInteger: '0',
  positiveInteger: '1',
  negativeInteger: '-1',
  nonPositiveInteger: '0',
  decimal: '0.0',
  double: '0.0',
  float: '0.0',
  boolean: 'true',
  date: '2026-01-01',
  dateTime: '2026-01-01T00:00:00Z',
  time: '00:00:00',
  gYear: '2026',
  gYearMonth: '2026-01',
  gMonthDay: '--01-01',
  gDay: '---01',
  gMonth: '--01',
  duration: 'P1D',
  base64Binary: 'c29hcA==',
  hexBinary: 'CAFE',
  anyURI: 'http://example.com',
  QName: 'ns:name',
  NMTOKEN: 'token',
  NCName: 'name',
  ID: 'id1',
  IDREF: 'id1',
  language: 'en',
  anyType: '?',
  anySimpleType: '?'
}

interface GenContext {
  project: Project
  /** namespace → prefix assignments for the whole message. */
  prefixes: Map<string, string>
  lines: string[]
}

export interface SampleOptions {
  /** rpc wrapper element name (operation name, or opName+"Response"). */
  rpcWrapper?: { name: string; ns: string }
}

/**
 * Generate the body payload XML (without SOAP envelope) for a message.
 * Returns one or more root elements, indented two spaces per level.
 */
export function generateMessageXml(
  project: Project,
  port: Port,
  operation: Operation,
  direction: 'request' | 'response'
): string {
  const msg: MessageRef | undefined =
    direction === 'request' ? operation.input : operation.output
  if (!msg) return `<!-- operation has no ${direction === 'request' ? 'input' : 'output'} message -->`

  const ctx: GenContext = { project, prefixes: new Map(), lines: [] }

  if (port.style === 'rpc') {
    const wrapperNs = msg.parts.length > 0 ? findRpcNamespace(project, operation) : ''
    const prefix = getPrefix(ctx, wrapperNs)
    const wrapperName =
      direction === 'request' ? operation.name : `${operation.name}Response`
    const attrs = xmlnsDecls(ctx)
    ctx.lines.push(`<${prefix}${wrapperName}${attrs}>`)
    for (const part of msg.parts) {
      if (part.type) {
        emitTypedElement(ctx, part.name, part.type, 1, [], false)
      } else if (part.element) {
        emitGlobalElement(ctx, part.element, 1, [])
      }
    }
    ctx.lines.push(`</${prefix}${wrapperName}>`)
    // Prefix declarations may have grown while emitting children.
    ctx.lines[0] = `<${prefix}${wrapperName}${xmlnsDecls(ctx)}>`
    return ctx.lines.join('\n')
  }

  // document style: each part's element is a root.
  for (const part of msg.parts) {
    if (part.element) {
      emitGlobalElement(ctx, part.element, 0, [])
    } else if (part.type) {
      emitTypedElement(ctx, part.name, part.type, 0, [], false)
    }
  }
  // Inject xmlns declarations on the first root element.
  if (ctx.lines.length > 0) {
    ctx.lines[0] = ctx.lines[0].replace(/^(<[\w:.-]+)/, `$1${xmlnsDecls(ctx)}`)
  }
  return ctx.lines.join('\n')
}

/** rpc wrapper namespace: WSDL binding body namespace ≈ service targetNamespace. */
function findRpcNamespace(project: Project, operation: Operation): string {
  return operation.input?.message.ns ?? project.services[0]?.name.ns ?? ''
}

function getPrefix(ctx: GenContext, ns: string): string {
  if (!ns) return ''
  let prefix = ctx.prefixes.get(ns)
  if (!prefix) {
    prefix = `ns${ctx.prefixes.size}`
    ctx.prefixes.set(ns, prefix)
  }
  return `${prefix}:`
}

function xmlnsDecls(ctx: GenContext): string {
  return [...ctx.prefixes.entries()].map(([ns, p]) => ` xmlns:${p}="${ns}"`).join('')
}

function indent(depth: number): string {
  return '  '.repeat(depth)
}

function isSchemaQualified(ctx: GenContext, def: TypeDef | undefined): boolean {
  if (!def) return true
  const file = ctx.project.files[def.declaredIn]
  return file?.kind === 'xsd' ? file.elementFormQualified : true
}

function emitGlobalElement(ctx: GenContext, q: QName, depth: number, path: string[]): void {
  const key = qnameKey(q)
  const def = ctx.project.types[key]
  const prefix = getPrefix(ctx, q.ns) // global elements are always qualified
  if (!def || def.kind !== 'element') {
    ctx.lines.push(`${indent(depth)}<${prefix}${q.local}>?</${prefix}${q.local}>`)
    return
  }
  const typeKey = def.inlineType ?? (def.type ? qnameKey(def.type) : undefined)
  emitElementWithType(ctx, `${prefix}${q.local}`, def.type, typeKey, depth, path)
}

function emitTypedElement(
  ctx: GenContext,
  name: string,
  type: QName,
  depth: number,
  path: string[],
  qualified: boolean,
  nsForQualified?: string
): void {
  const prefix = qualified && nsForQualified ? getPrefix(ctx, nsForQualified) : ''
  emitElementWithType(ctx, `${prefix}${name}`, type, qnameKey(type), depth, path)
}

function emitElementWithType(
  ctx: GenContext,
  taggedName: string,
  typeQ: QName | undefined,
  typeKey: string | undefined,
  depth: number,
  path: string[]
): void {
  const pad = indent(depth)

  // Primitive / unknown → single line with placeholder.
  if (typeQ && typeQ.ns === XSD_NS) {
    const value = PRIMITIVES[typeQ.local] ?? '?'
    ctx.lines.push(`${pad}<${taggedName}>${value}</${taggedName}>`)
    return
  }

  const def = typeKey ? ctx.project.types[typeKey] : undefined
  if (!def) {
    ctx.lines.push(`${pad}<${taggedName}>?</${taggedName}>`)
    return
  }

  if (def.kind === 'simple') {
    ctx.lines.push(`${pad}<${taggedName}>${simpleValue(ctx, def)}</${taggedName}>`)
    return
  }

  if (def.kind === 'element') {
    const innerKey = def.inlineType ?? (def.type ? qnameKey(def.type) : undefined)
    emitElementWithType(ctx, taggedName, def.type, innerKey, depth, path)
    return
  }

  // Complex type.
  if (typeKey && path.includes(typeKey)) {
    ctx.lines.push(`${pad}<${taggedName}><!-- recursive: ${def.name.local} --></${taggedName}>`)
    return
  }
  if (depth > MAX_DEPTH) {
    ctx.lines.push(`${pad}<${taggedName}><!-- max depth reached --></${taggedName}>`)
    return
  }

  const newPath = typeKey ? [...path, typeKey] : path
  const attrs = attributeSamples(ctx, def)
  ctx.lines.push(`${pad}<${taggedName}${attrs}>`)
  emitComplexContent(ctx, def, depth + 1, newPath)
  ctx.lines.push(`${pad}</${taggedName}>`)
}

/** Emit base-type content (extension chain) then own particles. */
function emitComplexContent(
  ctx: GenContext,
  def: ComplexTypeDef,
  depth: number,
  path: string[]
): void {
  if (def.base && def.base.ns !== XSD_NS) {
    const baseDef = ctx.project.types[qnameKey(def.base)]
    if (baseDef?.kind === 'complex' && def.derivation === 'extension' && !path.includes(qnameKey(def.base))) {
      emitComplexContent(ctx, baseDef, depth, [...path, qnameKey(def.base)])
    }
  }
  const qualified = isSchemaQualified(ctx, def)
  for (const particle of def.content) {
    emitParticle(ctx, particle, def, depth, path, qualified)
  }
}

function emitParticle(
  ctx: GenContext,
  p: Particle,
  owner: ComplexTypeDef,
  depth: number,
  path: string[],
  qualified: boolean
): void {
  const pad = indent(depth)
  switch (p.kind) {
    case 'element': {
      if (p.ref) {
        if (p.minOccurs === 0) ctx.lines.push(`${pad}<!-- Optional: -->`)
        emitGlobalElement(ctx, p.ref, depth, path)
        return
      }
      if (!p.name) return
      if (p.minOccurs === 0) ctx.lines.push(`${pad}<!-- Optional: -->`)
      const reps = p.maxOccurs === 'unbounded' || p.maxOccurs > 1 ? 2 : 1
      if (reps > 1) ctx.lines.push(`${pad}<!-- 1 or more repetitions: -->`)
      for (let i = 0; i < reps; i++) {
        if (p.type) {
          emitTypedElement(ctx, p.name, p.type, depth, path, qualified, owner.name.ns)
        } else {
          const prefix = qualified ? getPrefix(ctx, owner.name.ns) : ''
          ctx.lines.push(`${pad}<${prefix}${p.name}>?</${prefix}${p.name}>`)
        }
      }
      return
    }
    case 'choice': {
      const options = p.children ?? []
      ctx.lines.push(
        `${pad}<!-- You have a CHOICE of the next ${options.length} item(s): -->`
      )
      if (options.length > 0) {
        emitParticle(ctx, options[0], owner, depth, path, qualified)
        for (const alt of options.slice(1)) {
          if (alt.kind === 'element' && (alt.name || alt.ref)) {
            ctx.lines.push(`${pad}<!-- Alternative: ${alt.name ?? alt.ref?.local} -->`)
          }
        }
      }
      return
    }
    case 'sequence':
    case 'all':
      for (const child of p.children ?? []) {
        emitParticle(ctx, child, owner, depth, path, qualified)
      }
      return
    case 'any':
      ctx.lines.push(`${pad}<!-- You may enter ANY elements at this point -->`)
      return
  }
}

function attributeSamples(ctx: GenContext, def: ComplexTypeDef): string {
  return def.attributes
    .filter((a) => a.required)
    .map((a) => {
      const value =
        a.fixed ??
        (a.type
          ? a.type.ns === XSD_NS
            ? (PRIMITIVES[a.type.local] ?? '?')
            : simpleValueByKey(ctx, qnameKey(a.type))
          : '?')
      return ` ${a.name}="${value}"`
    })
    .join('')
}

function simpleValueByKey(ctx: GenContext, key: string, seen: string[] = []): string {
  const def = ctx.project.types[key]
  if (!def || def.kind !== 'simple' || seen.includes(key)) return '?'
  return simpleValue(ctx, def, seen.concat(key))
}

function simpleValue(
  ctx: GenContext,
  def: Extract<TypeDef, { kind: 'simple' }>,
  seen: string[] = []
): string {
  if (def.enumValues && def.enumValues.length > 0) return def.enumValues[0]
  if (def.base) {
    if (def.base.ns === XSD_NS) return PRIMITIVES[def.base.local] ?? 'string'
    return simpleValueByKey(ctx, qnameKey(def.base), seen)
  }
  return 'string'
}
