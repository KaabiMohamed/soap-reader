/**
 * Orchestrates parsing: reads WSDL/XSD files, follows their import/include
 * graph, and assembles the cross-linked project model (services, types, graph).
 */
import * as fs from 'node:fs'
import * as path from 'node:path'
import type { Element } from '@xmldom/xmldom'
import type {
  FileEdge,
  FileId,
  FileNode,
  MessagePart,
  Operation,
  Port,
  Problem,
  Service,
  TypeDef,
  WsdlFile,
  XsdFile
} from '../../shared/model'
import { qnameKey } from '../../shared/model'
import { NS, parseXml } from './xml-util'
import { parseSchema, type SchemaRef } from './xsd-parser'
import { parseWsdl, type ParsedWsdl } from './wsdl-parser'

export interface ResolveResult {
  files: Record<FileId, WsdlFile | XsdFile>
  services: Service[]
  types: Record<string, TypeDef>
  graph: { nodes: FileNode[]; edges: FileEdge[] }
  problems: Problem[]
}

interface FileReader {
  (filePath: string): string | null
}

const defaultReader: FileReader = (filePath) => {
  try {
    return fs.readFileSync(filePath, 'utf8')
  } catch {
    return null
  }
}

/**
 * Parse the given WSDL/XSD files and everything they transitively reference
 * on disk. `paths` should be absolute.
 */
export function resolveProject(paths: string[], readFile: FileReader = defaultReader): ResolveResult {
  const result: ResolveResult = {
    files: {},
    services: [],
    types: {},
    graph: { nodes: [], edges: [] },
    problems: []
  }

  // Accumulated raw WSDL structures across all files, keyed by QName key.
  const allMessages: Record<string, MessagePart[]> = {}
  const allPortTypes: ParsedWsdl['portTypes'] = {}
  const allBindings: ParsedWsdl['bindings'] = {}
  const rawServices: { raw: ParsedWsdl['services'][number]; declaredIn: FileId }[] = []

  const queue = paths.map((p) => path.resolve(p))
  const visited = new Set<FileId>()

  while (queue.length > 0) {
    const filePath = queue.shift()!
    if (visited.has(filePath)) continue
    visited.add(filePath)

    const text = readFile(filePath)
    if (text === null) {
      result.problems.push({ file: filePath, severity: 'error', message: 'Could not read file' })
      continue
    }

    const { doc, errors } = parseXml(text)
    for (const e of errors.slice(0, 3)) {
      result.problems.push({ file: filePath, severity: 'warning', message: `XML parse: ${e}` })
    }
    const root = doc?.documentElement
    if (!root) {
      result.problems.push({ file: filePath, severity: 'error', message: 'Not well-formed XML' })
      continue
    }

    if (root.namespaceURI === NS.WSDL11 && root.localName === 'definitions') {
      processWsdl(filePath, root)
    } else if (root.namespaceURI === NS.WSDL20 && root.localName === 'description') {
      // Detected but not modeled in v1.
      result.files[filePath] = {
        kind: 'wsdl',
        id: filePath,
        path: filePath,
        targetNamespace: root.getAttribute('targetNamespace') ?? '',
        wsdlVersion: '2.0',
        embeddedSchemas: [],
        serviceNames: []
      }
      result.graph.nodes.push({ id: filePath, kind: 'wsdl', label: path.basename(filePath) })
      result.problems.push({
        file: filePath,
        severity: 'warning',
        message: 'WSDL 2.0 is not supported yet; file listed but not parsed'
      })
    } else if (root.namespaceURI === NS.XSD && root.localName === 'schema') {
      processXsd(filePath, root)
    } else {
      result.problems.push({
        file: filePath,
        severity: 'warning',
        message: `Unrecognized root element {${root.namespaceURI}}${root.localName}`
      })
    }
  }

  assembleServices()
  return result

  function processWsdl(filePath: string, root: Element): void {
    const parsed = parseWsdl(root)
    const file: WsdlFile = {
      kind: 'wsdl',
      id: filePath,
      path: filePath,
      targetNamespace: parsed.targetNamespace,
      wsdlVersion: '1.1',
      embeddedSchemas: [],
      serviceNames: parsed.services.map((s) => s.name.local)
    }
    result.files[filePath] = file
    result.graph.nodes.push({ id: filePath, kind: 'wsdl', label: path.basename(filePath) })

    for (const imp of parsed.imports) {
      addEdge(filePath, filePath, 'wsdl:import', imp.location)
    }

    parsed.schemaElements.forEach((schemaEl, i) => {
      const schemaId: FileId = `${filePath}#schema[${i}]`
      file.embeddedSchemas.push(schemaId)
      result.graph.nodes.push({
        id: schemaId,
        kind: 'embedded-xsd',
        label: `${path.basename(filePath)} › schema[${i}]`
      })
      result.graph.edges.push({ from: filePath, to: schemaId, rel: 'embeds' })

      const schema = parseSchema(schemaEl, schemaId)
      const xsdFile: XsdFile = {
        kind: 'xsd',
        id: schemaId,
        path: filePath,
        targetNamespace: schema.targetNamespace,
        embeddedIn: filePath,
        typeNames: Object.values(schema.types).map((t) => t.name.local),
        elementFormQualified: schema.elementFormQualified
      }
      result.files[schemaId] = xsdFile
      mergeTypes(schema.types)
      result.problems.push(...schema.problems)
      for (const ref of schema.refs) {
        addSchemaRefEdge(schemaId, filePath, ref)
      }
    })

    Object.assign(allMessages, parsed.messages)
    Object.assign(allPortTypes, parsed.portTypes)
    Object.assign(allBindings, parsed.bindings)
    for (const raw of parsed.services) {
      rawServices.push({ raw, declaredIn: filePath })
    }
  }

  function processXsd(filePath: string, root: Element): void {
    const schema = parseSchema(root, filePath)
    result.files[filePath] = {
      kind: 'xsd',
      id: filePath,
      path: filePath,
      targetNamespace: schema.targetNamespace,
      typeNames: Object.values(schema.types).map((t) => t.name.local),
      elementFormQualified: schema.elementFormQualified
    }
    result.graph.nodes.push({ id: filePath, kind: 'xsd', label: path.basename(filePath) })
    mergeTypes(schema.types)
    result.problems.push(...schema.problems)
    for (const ref of schema.refs) {
      addSchemaRefEdge(filePath, filePath, ref)
    }
  }

  /** Record an import/include edge and queue the target file when it resolves. */
  function addSchemaRefEdge(fromId: FileId, baseFile: string, ref: SchemaRef): void {
    addEdge(fromId, baseFile, ref.rel, ref.location)
  }

  function addEdge(
    fromId: FileId,
    baseFile: string,
    rel: FileEdge['rel'],
    location: string | undefined
  ): void {
    // xsd:import without schemaLocation is legal (namespace-only): not an edge.
    if (!location) return

    if (/^https?:\/\//i.test(location)) {
      result.graph.edges.push({ from: fromId, to: null, rel, location, unresolved: true })
      result.problems.push({
        file: fromId,
        severity: 'warning',
        message: `Remote ${rel} not fetched: ${location}`
      })
      return
    }

    const target = path.resolve(path.dirname(baseFile), location)
    if (readFile(target) === null) {
      result.graph.edges.push({ from: fromId, to: null, rel, location, unresolved: true })
      result.problems.push({
        file: fromId,
        severity: 'warning',
        message: `Unresolved ${rel}: ${location}`
      })
      return
    }

    result.graph.edges.push({ from: fromId, to: target, rel, location })
    if (!visited.has(target)) queue.push(target)
  }

  function mergeTypes(types: Record<string, TypeDef>): void {
    for (const [key, def] of Object.entries(types)) {
      const existing = result.types[key]
      if (existing && existing.declaredIn !== def.declaredIn) {
        result.problems.push({
          file: def.declaredIn,
          severity: 'warning',
          message: `Duplicate type ${key} (already declared in ${existing.declaredIn}); keeping first`
        })
        continue
      }
      result.types[key] = def
    }
  }

  function assembleServices(): void {
    for (const { raw, declaredIn } of rawServices) {
      const ports: Port[] = []
      for (const rawPort of raw.ports) {
        const binding = allBindings[qnameKey(rawPort.binding)]
        if (!binding) {
          result.problems.push({
            file: declaredIn,
            severity: 'error',
            message: `Port ${rawPort.name}: binding ${qnameKey(rawPort.binding)} not found`
          })
          ports.push({
            name: rawPort.name,
            binding: rawPort.binding,
            soapVersion: 'other',
            address: rawPort.address,
            style: 'document',
            operations: []
          })
          continue
        }

        const portType = allPortTypes[qnameKey(binding.portType)]
        if (!portType) {
          result.problems.push({
            file: declaredIn,
            severity: 'error',
            message: `Binding ${binding.name.local}: portType ${qnameKey(binding.portType)} not found`
          })
        }

        const operations: Operation[] = (portType?.operations ?? []).map((op) => ({
          name: op.name,
          documentation: op.documentation,
          soapAction: binding.operations[op.name]?.soapAction,
          input: op.input ? messageRef(op.input, declaredIn) : undefined,
          output: op.output ? messageRef(op.output, declaredIn) : undefined,
          faults: op.faults.map((f) => messageRef(f.message, declaredIn))
        }))

        ports.push({
          name: rawPort.name,
          binding: rawPort.binding,
          soapVersion: binding.soapVersion,
          address: rawPort.address,
          style: binding.style,
          operations
        })
      }

      result.services.push({
        name: raw.name,
        declaredIn,
        documentation: raw.documentation,
        ports
      })
    }
  }

  function messageRef(message: { ns: string; local: string }, declaredIn: FileId) {
    const parts = allMessages[qnameKey(message)]
    if (!parts) {
      result.problems.push({
        file: declaredIn,
        severity: 'error',
        message: `Message ${qnameKey(message)} not found`
      })
      return { message, parts: [] }
    }
    return { message, parts }
  }
}
