import * as path from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveProject } from '../src/core/parser/resolver'
import { qnameKey } from '../src/shared/model'
import type { ComplexTypeDef, ElementDecl, SimpleTypeDef } from '../src/shared/model'

const FIXTURES = path.join(__dirname, 'fixtures')
const CALC_WSDL = path.join(FIXTURES, 'calculator', 'calculator.wsdl')
const LIB_WSDL = path.join(FIXTURES, 'library', 'library.wsdl')
const CONV_WSDL = path.join(FIXTURES, 'soap12', 'converter.wsdl')

const CALC_NS = 'http://example.com/calculator'
const LIB_TYPES_NS = 'http://example.com/library/types'

describe('calculator fixture (single wsdl, embedded schema)', () => {
  const result = resolveProject([CALC_WSDL])

  it('finds one service with one SOAP 1.1 port and four operations', () => {
    expect(result.services).toHaveLength(1)
    const svc = result.services[0]
    expect(svc.name).toEqual({ ns: CALC_NS, local: 'CalculatorService' })
    expect(svc.documentation).toBe('Calculator service fixture.')
    expect(svc.ports).toHaveLength(1)

    const port = svc.ports[0]
    expect(port.name).toBe('CalculatorPort')
    expect(port.soapVersion).toBe('1.1')
    expect(port.style).toBe('document')
    expect(port.address).toBe('http://localhost:8088/calculator')
    expect(port.operations.map((o) => o.name)).toEqual(['Add', 'Subtract', 'Multiply', 'Divide'])
  })

  it('resolves operation messages, soapAction and faults', () => {
    const ops = result.services[0].ports[0].operations
    const add = ops.find((o) => o.name === 'Add')!
    expect(add.soapAction).toBe('http://example.com/calculator/Add')
    expect(add.documentation).toBe('Adds two integers.')
    expect(add.input?.parts).toEqual([
      { name: 'parameters', element: { ns: CALC_NS, local: 'Add' }, type: undefined }
    ])

    const divide = ops.find((o) => o.name === 'Divide')!
    expect(divide.faults).toHaveLength(1)
    expect(divide.faults[0].parts[0].element).toEqual({ ns: CALC_NS, local: 'DivideByZeroFault' })
  })

  it('registers the embedded schema with its element declarations', () => {
    const wsdlFile = result.files[CALC_WSDL]
    expect(wsdlFile.kind).toBe('wsdl')
    if (wsdlFile.kind !== 'wsdl') return
    expect(wsdlFile.embeddedSchemas).toHaveLength(1)

    const addEl = result.types[qnameKey({ ns: CALC_NS, local: 'Add' })] as ElementDecl
    expect(addEl.kind).toBe('element')
    expect(addEl.inlineType).toBe(qnameKey({ ns: CALC_NS, local: 'Add$type' }))

    const addType = result.types[addEl.inlineType!] as ComplexTypeDef
    expect(addType.kind).toBe('complex')
    expect(addType.content).toHaveLength(2)
    expect(addType.content[0]).toMatchObject({
      kind: 'element',
      name: 'a',
      type: { ns: 'http://www.w3.org/2001/XMLSchema', local: 'int' }
    })
  })

  it('has an embeds edge and no problems', () => {
    expect(result.graph.edges.filter((e) => e.rel === 'embeds')).toHaveLength(1)
    expect(result.problems).toEqual([])
  })
})

describe('library fixture (wsdl → xsd → xsd includes)', () => {
  const result = resolveProject([LIB_WSDL])

  it('follows imports across files', () => {
    const ids = Object.keys(result.files)
    expect(ids).toContain(path.join(FIXTURES, 'library', 'book.xsd'))
    expect(ids).toContain(path.join(FIXTURES, 'library', 'common.xsd'))
  })

  it('builds the dependency graph with the broken include flagged', () => {
    const importEdge = result.graph.edges.find(
      (e) => e.rel === 'xsd:import' && e.location === 'book.xsd'
    )
    expect(importEdge?.to).toBe(path.join(FIXTURES, 'library', 'book.xsd'))

    const includeEdges = result.graph.edges.filter((e) => e.rel === 'xsd:include')
    expect(includeEdges).toHaveLength(2)
    const broken = includeEdges.find((e) => e.location === 'missing-legacy.xsd')
    expect(broken?.unresolved).toBe(true)
    expect(broken?.to).toBeNull()

    expect(
      result.problems.some((p) => p.message.includes('missing-legacy.xsd'))
    ).toBe(true)
  })

  it('parses enums, extension base, choice and occurrence constraints', () => {
    const genre = result.types[qnameKey({ ns: LIB_TYPES_NS, local: 'Genre' })] as SimpleTypeDef
    expect(genre.kind).toBe('simple')
    expect(genre.enumValues).toEqual(['FICTION', 'NON_FICTION', 'POETRY'])

    const author = result.types[qnameKey({ ns: LIB_TYPES_NS, local: 'Author' })] as ComplexTypeDef
    expect(author.base).toEqual({ ns: LIB_TYPES_NS, local: 'Person' })
    expect(author.derivation).toBe('extension')

    const book = result.types[qnameKey({ ns: LIB_TYPES_NS, local: 'Book' })] as ComplexTypeDef
    const authors = book.content.find((p) => p.name === 'author')!
    expect(authors.maxOccurs).toBe('unbounded')
    const published = book.content.find((p) => p.name === 'publishedOn')!
    expect(published.minOccurs).toBe(0)
    const choice = book.content.find((p) => p.kind === 'choice')!
    expect(choice.children?.map((c) => c.name)).toEqual(['paperback', 'ebookFormat'])
    expect(book.attributes).toMatchObject([
      { name: 'inStock', required: true },
      { name: 'shelf', required: false }
    ])

    const isbn = result.types[qnameKey({ ns: LIB_TYPES_NS, local: 'Isbn' })] as SimpleTypeDef
    expect(isbn.pattern).toBe('[0-9]{3}-[0-9]{10}')
  })

  it('links the operation input element to the imported schema', () => {
    const op = result.services[0].ports[0].operations[0]
    expect(op.name).toBe('SearchBooks')
    expect(op.input?.parts[0].element).toEqual({ ns: LIB_TYPES_NS, local: 'SearchBooks' })
  })
})

describe('soap12 fixture (dual bindings, rpc style)', () => {
  const result = resolveProject([CONV_WSDL])

  it('exposes both SOAP versions on one service', () => {
    expect(result.services).toHaveLength(1)
    const ports = result.services[0].ports
    expect(ports.map((p) => [p.name, p.soapVersion])).toEqual([
      ['ConverterSoapPort', '1.1'],
      ['ConverterSoap12Port', '1.2']
    ])
    expect(ports[0].style).toBe('rpc')
    expect(ports[1].address).toBe('http://localhost:7070/converter12')
  })

  it('handles rpc-style type parts', () => {
    const op = result.services[0].ports[0].operations[0]
    expect(op.input?.parts[0]).toEqual({
      name: 'celsius',
      element: undefined,
      type: { ns: 'http://www.w3.org/2001/XMLSchema', local: 'double' }
    })
  })
})
