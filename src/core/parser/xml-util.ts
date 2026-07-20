/**
 * Namespace-aware DOM helpers on top of @xmldom/xmldom.
 * All QName resolution uses in-scope xmlns declarations of the context element.
 */
import { DOMParser } from '@xmldom/xmldom'
import type { Document, Element, Node } from '@xmldom/xmldom'
import type { QName } from '../../shared/model'

export const NS = {
  WSDL11: 'http://schemas.xmlsoap.org/wsdl/',
  WSDL20: 'http://www.w3.org/ns/wsdl',
  SOAP11: 'http://schemas.xmlsoap.org/wsdl/soap/',
  SOAP12: 'http://schemas.xmlsoap.org/wsdl/soap12/',
  XSD: 'http://www.w3.org/2001/XMLSchema'
} as const

export interface ParsedXml {
  doc: Document | null
  errors: string[]
}

/** Parse XML text; parse errors are collected, never thrown. */
export function parseXml(xml: string): ParsedXml {
  const errors: string[] = []
  try {
    const doc = new DOMParser({
      onError: (level, message) => {
        if (level === 'error' || level === 'fatalError') errors.push(message)
      }
    }).parseFromString(xml, 'text/xml')
    return { doc, errors }
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err))
    return { doc: null, errors }
  }
}

const ELEMENT_NODE = 1

export function isElement(node: Node): node is Element {
  return node.nodeType === ELEMENT_NODE
}

/** Direct element children matching namespace + localName. */
export function children(el: Element, ns: string, local: string): Element[] {
  const out: Element[] = []
  for (let i = 0; i < el.childNodes.length; i++) {
    const child = el.childNodes[i]
    if (isElement(child) && child.namespaceURI === ns && child.localName === local) {
      out.push(child)
    }
  }
  return out
}

/** All direct element children. */
export function childElements(el: Element): Element[] {
  const out: Element[] = []
  for (let i = 0; i < el.childNodes.length; i++) {
    const child = el.childNodes[i]
    if (isElement(child)) out.push(child)
  }
  return out
}

export function firstChild(el: Element, ns: string, local: string): Element | undefined {
  return children(el, ns, local)[0]
}

/** Attribute value or undefined (empty string counts as present). */
export function attr(el: Element, name: string): string | undefined {
  return el.hasAttribute(name) ? el.getAttribute(name)! : undefined
}

/**
 * Resolve a QName string (e.g. "tns:Book" or "Book") against the xmlns
 * declarations in scope at `context`. Unprefixed names resolve to the default
 * namespace when one is declared, else to the empty namespace.
 */
export function resolveQName(context: Element, value: string): QName {
  const idx = value.indexOf(':')
  const prefix = idx >= 0 ? value.slice(0, idx) : null
  const local = idx >= 0 ? value.slice(idx + 1) : value
  const ns = lookupNamespace(context, prefix) ?? ''
  return { ns, local }
}

/** Walk ancestors for an xmlns declaration. prefix=null → default namespace. */
export function lookupNamespace(context: Element, prefix: string | null): string | undefined {
  const attrName = prefix === null ? 'xmlns' : `xmlns:${prefix}`
  let node: Node | null = context
  while (node && isElement(node)) {
    const value = (node as Element).getAttribute(attrName)
    if (value !== null && value !== '') return value
    node = node.parentNode
  }
  // Built-in binding that needs no declaration.
  if (prefix === 'xml') return 'http://www.w3.org/XML/1998/namespace'
  return undefined
}

/** Text content of a wsdl:documentation / xsd:documentation child, if any. */
export function documentation(el: Element): string | undefined {
  for (const child of childElements(el)) {
    if (child.localName === 'documentation') {
      // xsd:annotation/xsd:documentation nests one deeper
      const text = child.textContent?.trim()
      return text || undefined
    }
    if (child.localName === 'annotation' && child.namespaceURI === NS.XSD) {
      const doc = firstChild(child, NS.XSD, 'documentation')
      const text = doc?.textContent?.trim()
      if (text) return text
    }
  }
  return undefined
}

/** Parse minOccurs/maxOccurs attributes with XSD defaults. */
export function occurs(el: Element): { minOccurs: number; maxOccurs: number | 'unbounded' } {
  const min = attr(el, 'minOccurs')
  const max = attr(el, 'maxOccurs')
  return {
    minOccurs: min !== undefined ? parseInt(min, 10) : 1,
    maxOccurs: max === 'unbounded' ? 'unbounded' : max !== undefined ? parseInt(max, 10) : 1
  }
}
