/**
 * Parses one <xsd:schema> element into TypeDefs.
 * Import/include resolution across files is the resolver's job — this module
 * only reports the schemaLocations it references.
 */
import type { Element } from '@xmldom/xmldom'
import type {
  AttributeDef,
  FileId,
  Particle,
  Problem,
  QName,
  TypeDef
} from '../../shared/model'
import { qnameKey } from '../../shared/model'
import { NS, attr, childElements, children, firstChild, occurs, resolveQName } from './xml-util'

export interface SchemaRef {
  rel: 'xsd:import' | 'xsd:include'
  /** Raw schemaLocation attribute (may be missing for xsd:import). */
  location?: string
  namespace?: string
}

export interface ParsedSchema {
  targetNamespace: string
  elementFormQualified: boolean
  /** Named types + global elements declared in this schema, keyed `{ns}local`. */
  types: Record<string, TypeDef>
  refs: SchemaRef[]
  problems: Problem[]
}

export function parseSchema(schemaEl: Element, fileId: FileId): ParsedSchema {
  const targetNamespace = attr(schemaEl, 'targetNamespace') ?? ''
  const elementFormQualified = attr(schemaEl, 'elementFormDefault') === 'qualified'
  const out: ParsedSchema = {
    targetNamespace,
    elementFormQualified,
    types: {},
    refs: [],
    problems: []
  }

  for (const child of childElements(schemaEl)) {
    if (child.namespaceURI !== NS.XSD) continue
    switch (child.localName) {
      case 'import':
        out.refs.push({
          rel: 'xsd:import',
          location: attr(child, 'schemaLocation'),
          namespace: attr(child, 'namespace')
        })
        break
      case 'include':
      case 'redefine':
        out.refs.push({ rel: 'xsd:include', location: attr(child, 'schemaLocation') })
        break
      case 'complexType':
        addNamedComplexType(out, child, fileId)
        break
      case 'simpleType':
        addNamedSimpleType(out, child, fileId)
        break
      case 'element':
        addGlobalElement(out, child, fileId)
        break
      default:
        // attributeGroup/group/notation/annotation: not modeled in v1
        break
    }
  }
  return out
}

function addNamedComplexType(out: ParsedSchema, el: Element, fileId: FileId): void {
  const name = attr(el, 'name')
  if (!name) return
  const qname: QName = { ns: out.targetNamespace, local: name }
  out.types[qnameKey(qname)] = parseComplexType(out, el, qname, fileId)
}

function addNamedSimpleType(out: ParsedSchema, el: Element, fileId: FileId): void {
  const name = attr(el, 'name')
  if (!name) return
  const qname: QName = { ns: out.targetNamespace, local: name }
  out.types[qnameKey(qname)] = parseSimpleType(el, qname, fileId)
}

function addGlobalElement(out: ParsedSchema, el: Element, fileId: FileId): void {
  const name = attr(el, 'name')
  if (!name) return
  const qname: QName = { ns: out.targetNamespace, local: name }
  const typeAttr = attr(el, 'type')

  if (typeAttr) {
    out.types[qnameKey(qname)] = {
      kind: 'element',
      name: qname,
      declaredIn: fileId,
      type: resolveQName(el, typeAttr)
    }
    return
  }

  // Anonymous inline type → registered under a synthetic key.
  const inline = firstChild(el, NS.XSD, 'complexType') ?? firstChild(el, NS.XSD, 'simpleType')
  if (inline) {
    const synthetic: QName = { ns: out.targetNamespace, local: `${name}$type` }
    const syntheticKey = qnameKey(synthetic)
    out.types[syntheticKey] =
      inline.localName === 'complexType'
        ? parseComplexType(out, inline, synthetic, fileId)
        : parseSimpleType(inline, synthetic, fileId)
    out.types[qnameKey(qname)] = {
      kind: 'element',
      name: qname,
      declaredIn: fileId,
      inlineType: syntheticKey
    }
  } else {
    // No type at all → xsd:anyType element
    out.types[qnameKey(qname)] = { kind: 'element', name: qname, declaredIn: fileId }
  }
}

function parseComplexType(
  out: ParsedSchema,
  el: Element,
  name: QName,
  fileId: FileId
): TypeDef {
  const def: TypeDef = {
    kind: 'complex',
    name,
    declaredIn: fileId,
    abstract: attr(el, 'abstract') === 'true' || undefined,
    content: [],
    attributes: []
  }

  const complexContent = firstChild(el, NS.XSD, 'complexContent')
  const simpleContent = firstChild(el, NS.XSD, 'simpleContent')
  let body: Element = el

  const derived =
    (complexContent && (firstChild(complexContent, NS.XSD, 'extension') ?? firstChild(complexContent, NS.XSD, 'restriction'))) ??
    (simpleContent && (firstChild(simpleContent, NS.XSD, 'extension') ?? firstChild(simpleContent, NS.XSD, 'restriction')))
  if (derived) {
    const base = attr(derived, 'base')
    if (base) def.base = resolveQName(derived, base)
    def.derivation = derived.localName === 'extension' ? 'extension' : 'restriction'
    body = derived
  }

  for (const child of childElements(body)) {
    if (child.namespaceURI !== NS.XSD) continue
    switch (child.localName) {
      case 'sequence':
      case 'all':
      case 'choice': {
        const group = parseGroup(out, child, name, fileId)
        // Flatten the (single) top-level sequence into content for readability;
        // keep nested choice/all groups as structured particles.
        if (child.localName === 'sequence' && group.children) {
          def.content.push(...group.children)
        } else {
          def.content.push(group)
        }
        break
      }
      case 'attribute':
        def.attributes.push(parseAttribute(child))
        break
      default:
        break
    }
  }
  return def
}

function parseGroup(out: ParsedSchema, el: Element, parent: QName, fileId: FileId): Particle {
  const { minOccurs, maxOccurs } = occurs(el)
  const group: Particle = {
    kind: el.localName as 'sequence' | 'choice' | 'all',
    minOccurs,
    maxOccurs,
    children: []
  }
  for (const child of childElements(el)) {
    if (child.namespaceURI !== NS.XSD) continue
    switch (child.localName) {
      case 'element':
        group.children!.push(parseElementParticle(out, child, parent, fileId))
        break
      case 'sequence':
      case 'choice':
      case 'all':
        group.children!.push(parseGroup(out, child, parent, fileId))
        break
      case 'any': {
        const o = occurs(child)
        group.children!.push({ kind: 'any', minOccurs: o.minOccurs, maxOccurs: o.maxOccurs })
        break
      }
      default:
        break
    }
  }
  return group
}

function parseElementParticle(
  out: ParsedSchema,
  el: Element,
  parent: QName,
  fileId: FileId
): Particle {
  const { minOccurs, maxOccurs } = occurs(el)
  const ref = attr(el, 'ref')
  if (ref) {
    return { kind: 'element', ref: resolveQName(el, ref), minOccurs, maxOccurs }
  }

  const name = attr(el, 'name') ?? ''
  const particle: Particle = {
    kind: 'element',
    name,
    minOccurs,
    maxOccurs,
    nillable: attr(el, 'nillable') === 'true' || undefined
  }

  const typeAttr = attr(el, 'type')
  if (typeAttr) {
    particle.type = resolveQName(el, typeAttr)
  } else {
    // Inline anonymous type on a nested element → synthetic `Parent.child$type`.
    const inline = firstChild(el, NS.XSD, 'complexType') ?? firstChild(el, NS.XSD, 'simpleType')
    if (inline) {
      const synthetic: QName = { ns: out.targetNamespace, local: `${parent.local}.${name}$type` }
      out.types[qnameKey(synthetic)] =
        inline.localName === 'complexType'
          ? parseComplexType(out, inline, synthetic, fileId)
          : parseSimpleType(inline, synthetic, fileId)
      particle.type = synthetic
    }
  }
  return particle
}

function parseAttribute(el: Element): AttributeDef {
  const typeAttr = attr(el, 'type')
  return {
    name: attr(el, 'name') ?? attr(el, 'ref') ?? '',
    type: typeAttr ? resolveQName(el, typeAttr) : undefined,
    required: attr(el, 'use') === 'required',
    fixed: attr(el, 'fixed')
  }
}

function parseSimpleType(el: Element, name: QName, fileId: FileId): TypeDef {
  const def: TypeDef = { kind: 'simple', name, declaredIn: fileId }
  const restriction = firstChild(el, NS.XSD, 'restriction')
  if (restriction) {
    const base = attr(restriction, 'base')
    if (base) def.base = resolveQName(restriction, base)
    const enums: string[] = []
    const facets: Record<string, string> = {}
    for (const facet of childElements(restriction)) {
      if (facet.namespaceURI !== NS.XSD) continue
      const value = attr(facet, 'value')
      if (value === undefined || facet.localName === null) continue
      if (facet.localName === 'enumeration') enums.push(value)
      else if (facet.localName === 'pattern') def.pattern = value
      else facets[facet.localName] = value
    }
    if (enums.length > 0) def.enumValues = enums
    if (Object.keys(facets).length > 0) def.facets = facets
  } else {
    // list/union → treat as string-ish; record base of xsd:list itemType when present
    const list = firstChild(el, NS.XSD, 'list')
    const itemType = list && attr(list, 'itemType')
    if (list && itemType) def.base = resolveQName(list, itemType)
  }
  return def
}

/** Convenience: list embedded <xsd:schema> elements of a <wsdl:types>. */
export function schemasIn(typesEl: Element): Element[] {
  return children(typesEl, NS.XSD, 'schema')
}
