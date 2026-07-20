/**
 * Parses one WSDL 1.1 document into raw per-file structures.
 * Cross-file linking (imports, messages declared elsewhere) is the resolver's job.
 */
import type { Element } from '@xmldom/xmldom'
import type { MessagePart, QName } from '../../shared/model'
import { qnameKey } from '../../shared/model'
import { NS, attr, children, documentation, firstChild, resolveQName } from './xml-util'

export interface RawPortTypeOperation {
  name: string
  documentation?: string
  input?: QName
  output?: QName
  faults: { name: string; message: QName }[]
}

export interface RawPortType {
  name: QName
  operations: RawPortTypeOperation[]
}

export interface RawBindingOperation {
  soapAction?: string
  style?: 'document' | 'rpc'
}

export interface RawBinding {
  name: QName
  portType: QName
  soapVersion: '1.1' | '1.2' | 'other'
  style: 'document' | 'rpc'
  operations: Record<string, RawBindingOperation>
}

export interface RawPort {
  name: string
  binding: QName
  address?: string
}

export interface RawService {
  name: QName
  documentation?: string
  ports: RawPort[]
}

export interface ParsedWsdl {
  name?: string
  targetNamespace: string
  documentation?: string
  imports: { namespace?: string; location?: string }[]
  /** Embedded <xsd:schema> elements inside <wsdl:types>. */
  schemaElements: Element[]
  /** wsdl:message parts, keyed by `{tns}messageName`. */
  messages: Record<string, MessagePart[]>
  portTypes: Record<string, RawPortType>
  bindings: Record<string, RawBinding>
  services: RawService[]
}

export function parseWsdl(definitions: Element): ParsedWsdl {
  const targetNamespace = attr(definitions, 'targetNamespace') ?? ''
  const out: ParsedWsdl = {
    name: attr(definitions, 'name'),
    targetNamespace,
    documentation: documentation(definitions),
    imports: [],
    schemaElements: [],
    messages: {},
    portTypes: {},
    bindings: {},
    services: []
  }

  for (const imp of children(definitions, NS.WSDL11, 'import')) {
    out.imports.push({ namespace: attr(imp, 'namespace'), location: attr(imp, 'location') })
  }

  for (const typesEl of children(definitions, NS.WSDL11, 'types')) {
    out.schemaElements.push(...children(typesEl, NS.XSD, 'schema'))
  }

  for (const msg of children(definitions, NS.WSDL11, 'message')) {
    const name = attr(msg, 'name')
    if (!name) continue
    const parts: MessagePart[] = []
    for (const part of children(msg, NS.WSDL11, 'part')) {
      const element = attr(part, 'element')
      const type = attr(part, 'type')
      parts.push({
        name: attr(part, 'name') ?? '',
        element: element ? resolveQName(part, element) : undefined,
        type: type ? resolveQName(part, type) : undefined
      })
    }
    out.messages[qnameKey({ ns: targetNamespace, local: name })] = parts
  }

  for (const pt of children(definitions, NS.WSDL11, 'portType')) {
    const name = attr(pt, 'name')
    if (!name) continue
    const qname: QName = { ns: targetNamespace, local: name }
    const operations: RawPortTypeOperation[] = []
    for (const op of children(pt, NS.WSDL11, 'operation')) {
      const opName = attr(op, 'name')
      if (!opName) continue
      const input = firstChild(op, NS.WSDL11, 'input')
      const output = firstChild(op, NS.WSDL11, 'output')
      const faults = children(op, NS.WSDL11, 'fault')
      const msgQName = (el: Element | undefined): QName | undefined => {
        const m = el && attr(el, 'message')
        return m ? resolveQName(el!, m) : undefined
      }
      operations.push({
        name: opName,
        documentation: documentation(op),
        input: msgQName(input),
        output: msgQName(output),
        faults: faults.flatMap((f) => {
          const m = msgQName(f)
          return m ? [{ name: attr(f, 'name') ?? '', message: m }] : []
        })
      })
    }
    out.portTypes[qnameKey(qname)] = { name: qname, operations }
  }

  for (const binding of children(definitions, NS.WSDL11, 'binding')) {
    const name = attr(binding, 'name')
    const type = attr(binding, 'type')
    if (!name || !type) continue
    const qname: QName = { ns: targetNamespace, local: name }

    const soap11 = firstChild(binding, NS.SOAP11, 'binding')
    const soap12 = firstChild(binding, NS.SOAP12, 'binding')
    const soapBinding = soap11 ?? soap12
    const soapVersion: RawBinding['soapVersion'] = soap11 ? '1.1' : soap12 ? '1.2' : 'other'
    const style = (soapBinding && attr(soapBinding, 'style')) === 'rpc' ? 'rpc' : 'document'

    const operations: Record<string, RawBindingOperation> = {}
    for (const op of children(binding, NS.WSDL11, 'operation')) {
      const opName = attr(op, 'name')
      if (!opName) continue
      const soapOp =
        firstChild(op, NS.SOAP11, 'operation') ?? firstChild(op, NS.SOAP12, 'operation')
      operations[opName] = {
        soapAction: soapOp ? attr(soapOp, 'soapAction') : undefined,
        style: soapOp && attr(soapOp, 'style') === 'rpc' ? 'rpc' : undefined
      }
    }

    out.bindings[qnameKey(qname)] = {
      name: qname,
      portType: resolveQName(binding, type),
      soapVersion,
      style,
      operations
    }
  }

  for (const service of children(definitions, NS.WSDL11, 'service')) {
    const name = attr(service, 'name')
    if (!name) continue
    const ports: RawPort[] = []
    for (const port of children(service, NS.WSDL11, 'port')) {
      const portName = attr(port, 'name')
      const binding = attr(port, 'binding')
      if (!portName || !binding) continue
      const address =
        firstChild(port, NS.SOAP11, 'address') ?? firstChild(port, NS.SOAP12, 'address')
      ports.push({
        name: portName,
        binding: resolveQName(port, binding),
        address: address ? attr(address, 'location') : undefined
      })
    }
    out.services.push({
      name: { ns: targetNamespace, local: name },
      documentation: documentation(service),
      ports
    })
  }

  return out
}
