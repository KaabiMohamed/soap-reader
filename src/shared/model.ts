/**
 * Data model shared between main (parser/scanner) and renderer (views).
 * Pure types — no runtime code.
 */

/** Qualified name. Key form used in records: `{ns}local` (see `qnameKey`). */
export interface QName {
  ns: string
  local: string
}

/** Absolute file path, or `absPath#schema[i]` for schemas embedded in a WSDL. */
export type FileId = string

export interface Project {
  rootDir: string
  scannedAt: string
  files: Record<FileId, WsdlFile | XsdFile>
  services: Service[]
  /** All named types/elements, keyed by `{ns}local`. */
  types: Record<string, TypeDef>
  graph: { nodes: FileNode[]; edges: FileEdge[] }
  sourceRefs: SourceRef[]
  endpoints: EndpointRef[]
  problems: Problem[]
  /** Scan stats for the UI footer. */
  stats: { filesWalked: number; filesScanned: number; durationMs: number }
}

export interface WsdlFile {
  kind: 'wsdl'
  id: FileId
  path: string
  targetNamespace: string
  wsdlVersion: '1.1' | '2.0'
  embeddedSchemas: FileId[]
  serviceNames: string[]
}

export interface XsdFile {
  kind: 'xsd'
  id: FileId
  path: string
  targetNamespace: string
  /** Set when this schema is embedded inside a WSDL's <wsdl:types>. */
  embeddedIn?: FileId
  typeNames: string[]
  /** elementFormDefault="qualified" — drives prefixing in generated samples. */
  elementFormQualified: boolean
}

export interface Service {
  name: QName
  declaredIn: FileId
  documentation?: string
  ports: Port[]
}

export interface Port {
  name: string
  binding: QName
  soapVersion: '1.1' | '1.2' | 'other'
  /** From soap:address location, when present. */
  address?: string
  style: 'document' | 'rpc'
  operations: Operation[]
}

export interface Operation {
  name: string
  soapAction?: string
  documentation?: string
  input?: MessageRef
  output?: MessageRef
  faults: MessageRef[]
}

export interface MessageRef {
  message: QName
  parts: MessagePart[]
}

/** Exactly one of `element` (doc/literal) or `type` (rpc) is set. */
export interface MessagePart {
  name: string
  element?: QName
  type?: QName
}

export type TypeDef = ComplexTypeDef | SimpleTypeDef | ElementDecl

export interface ComplexTypeDef {
  kind: 'complex'
  name: QName
  declaredIn: FileId
  abstract?: boolean
  base?: QName
  derivation?: 'extension' | 'restriction'
  content: Particle[]
  attributes: AttributeDef[]
}

export interface Particle {
  kind: 'element' | 'choice' | 'sequence' | 'all' | 'any'
  name?: string
  type?: QName
  /** Reference to a global element declaration. */
  ref?: QName
  minOccurs: number
  maxOccurs: number | 'unbounded'
  nillable?: boolean
  /** For choice/sequence/all groups. */
  children?: Particle[]
}

export interface AttributeDef {
  name: string
  type?: QName
  required: boolean
  fixed?: string
}

export interface SimpleTypeDef {
  kind: 'simple'
  name: QName
  declaredIn: FileId
  base?: QName
  enumValues?: string[]
  pattern?: string
  facets?: Record<string, string>
}

export interface ElementDecl {
  kind: 'element'
  name: QName
  declaredIn: FileId
  type?: QName
  /** Synthetic key into `Project.types` for anonymous inline types. */
  inlineType?: string
}

export interface FileNode {
  id: FileId
  kind: 'wsdl' | 'xsd' | 'embedded-xsd'
  label: string
}

export interface FileEdge {
  from: FileId
  /** null when the schemaLocation could not be resolved. */
  to: FileId | null
  rel: 'wsdl:import' | 'xsd:import' | 'xsd:include' | 'embeds'
  /** The raw schemaLocation/location attribute value. */
  location?: string
  unresolved?: boolean
}

export interface SourceRef {
  file: string
  line: number
  lang: 'java' | 'csharp' | 'other'
  kind: 'annotation' | 'stub-class' | 'wsdl-filename' | 'service-name'
  matchedText: string
  /** `{ns}local` of the service this ref was tied to, when determinable. */
  serviceKey?: string
  confidence: 'high' | 'medium' | 'low'
}

export interface EndpointRef {
  file: string
  line: number
  url: string
  propertyKey?: string
  serviceKey?: string
  confidence: 'high' | 'medium' | 'low'
}

export interface Problem {
  file?: FileId
  severity: 'error' | 'warning'
  message: string
}

/** Canonical string key for a QName: `{ns}local`. */
export function qnameKey(q: QName): string {
  return `{${q.ns}}${q.local}`
}

export function parseQnameKey(key: string): QName {
  const m = /^\{(.*)\}(.+)$/.exec(key)
  if (!m) return { ns: '', local: key }
  return { ns: m[1], local: m[2] }
}
