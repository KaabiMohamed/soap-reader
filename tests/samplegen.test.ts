import * as path from 'node:path'
import { describe, expect, it } from 'vitest'
import { DOMParser } from '@xmldom/xmldom'
import { resolveProject } from '../src/core/parser/resolver'
import { generateSample } from '../src/core/samplegen'
import { generateMessageXml } from '../src/core/samplegen/sample-xml'
import type { Project } from '../src/shared/model'

const FIXTURES = path.join(__dirname, 'fixtures')

function projectFrom(...wsdls: string[]): Project {
  const parsed = resolveProject(wsdls)
  return {
    rootDir: FIXTURES,
    scannedAt: '',
    files: parsed.files,
    services: parsed.services,
    types: parsed.types,
    graph: parsed.graph,
    sourceRefs: [],
    endpoints: [],
    problems: parsed.problems,
    stats: { filesWalked: 0, filesScanned: 0, durationMs: 0 }
  }
}

const calc = projectFrom(path.join(FIXTURES, 'calculator', 'calculator.wsdl'))
const lib = projectFrom(path.join(FIXTURES, 'library', 'library.wsdl'))
const conv = projectFrom(path.join(FIXTURES, 'soap12', 'converter.wsdl'))

const CALC_KEY = '{http://example.com/calculator}CalculatorService'
const LIB_KEY = '{http://example.com/library}LibraryService'
const CONV_KEY = '{http://example.com/converter}ConverterService'

function parseOk(xml: string): void {
  let error: string | null = null
  new DOMParser({
    onError: (_level, msg) => {
      error = error ?? msg
    }
  }).parseFromString(xml, 'text/xml')
  expect(error).toBeNull()
}

describe('calculator samples (doc/literal, embedded schema)', () => {
  const { xml } = generateSample(calc, CALC_KEY, 'CalculatorPort', 'Add', 'request', {
    soapVersion: '1.1'
  })

  it('produces a well-formed SOAP 1.1 envelope', () => {
    parseOk(xml)
    expect(xml).toContain('xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"')
    expect(xml).toContain('<soapenv:Body>')
  })

  it('emits the request element with int placeholders', () => {
    expect(xml).toContain('xmlns:ns0="http://example.com/calculator"')
    expect(xml).toContain('<ns0:Add')
    expect(xml).toContain('<ns0:a>0</ns0:a>')
    expect(xml).toContain('<ns0:b>0</ns0:b>')
  })

  it('response sample uses the output message', () => {
    const res = generateSample(calc, CALC_KEY, 'CalculatorPort', 'Divide', 'response', {
      soapVersion: '1.1'
    })
    parseOk(res.xml)
    expect(res.xml).toContain('<ns0:DivideResponse')
    expect(res.xml).toContain('<ns0:result>0.0</ns0:result>')
  })

  it('supports SOAP 1.2 envelopes', () => {
    const soap12 = generateSample(calc, CALC_KEY, 'CalculatorPort', 'Add', 'request', {
      soapVersion: '1.2'
    })
    expect(soap12.xml).toContain('xmlns:soapenv="http://www.w3.org/2003/05/soap-envelope"')
  })

  it('includes a WSS UsernameToken when requested', () => {
    const wss = generateSample(calc, CALC_KEY, 'CalculatorPort', 'Add', 'request', {
      soapVersion: '1.1',
      wss: { username: 'admin', password: 'p<w' }
    })
    parseOk(wss.xml)
    expect(wss.xml).toContain('<wsse:Username>admin</wsse:Username>')
    expect(wss.xml).toContain('p&lt;w')
  })
})

describe('library samples (imports, choice, enum, occurrence)', () => {
  const svc = lib.services[0]
  const port = svc.ports[0]
  const op = port.operations[0]
  const requestXml = generateMessageXml(lib, port, op, 'request')
  const responseXml = generateMessageXml(lib, port, op, 'response')

  it('marks optional elements with a comment', () => {
    // SearchBooks.genre is minOccurs=0
    expect(requestXml).toContain('<!-- Optional: -->')
  })

  it('uses the first enum value for enum-typed elements', () => {
    expect(responseXml).toContain('>FICTION<')
  })

  it('repeats unbounded elements twice with a comment', () => {
    expect(responseXml).toContain('<!-- 1 or more repetitions: -->')
    expect((responseXml.match(/<ns\d+:author>/g) ?? []).length).toBeGreaterThanOrEqual(2)
  })

  it('renders the choice with the first branch and alternatives comment', () => {
    expect(responseXml).toContain('CHOICE')
    expect(responseXml).toContain('paperback')
    expect(responseXml).toContain('<!-- Alternative: ebookFormat -->')
  })

  it('emits required attributes with placeholder values', () => {
    expect(responseXml).toMatch(/<ns\d+:book inStock="true">/)
  })

  it('walks extension chains (Author extends Person)', () => {
    expect(responseXml).toContain('firstName')
    expect(responseXml).toContain('penName')
  })

  it('resolves simpleType restriction chains to base placeholders', () => {
    // Isbn restricts xsd:string with a pattern → "string"
    expect(responseXml).toMatch(/<ns\d+:isbn>string<\/ns\d+:isbn>/)
  })

  it('full envelope round-trip parses', () => {
    const { xml } = generateSample(lib, LIB_KEY, 'LibraryPort', 'SearchBooks', 'response', {
      soapVersion: '1.1'
    })
    parseOk(xml)
  })
})

describe('converter samples (rpc style, type parts)', () => {
  it('wraps rpc requests in an operation element', () => {
    const { xml } = generateSample(conv, CONV_KEY, 'ConverterSoapPort', 'CelsiusToFahrenheit', 'request', {
      soapVersion: '1.1'
    })
    parseOk(xml)
    expect(xml).toMatch(/<ns0:CelsiusToFahrenheit xmlns:ns0="http:\/\/example.com\/converter">/)
    expect(xml).toContain('<celsius>0.0</celsius>')
  })

  it('names the rpc response wrapper with the Response suffix', () => {
    const { xml } = generateSample(conv, CONV_KEY, 'ConverterSoap12Port', 'CelsiusToFahrenheit', 'response', {
      soapVersion: '1.2'
    })
    parseOk(xml)
    expect(xml).toContain('<ns0:CelsiusToFahrenheitResponse')
    expect(xml).toContain('<fahrenheit>0.0</fahrenheit>')
  })
})

describe('recursion guard', () => {
  it('stops on self-referencing types', () => {
    // Build a tiny in-memory project with a recursive type.
    const recursive: Project = {
      ...calc,
      types: {
        '{urn:t}Node': {
          kind: 'complex',
          name: { ns: 'urn:t', local: 'Node' },
          declaredIn: 'mem',
          content: [
            { kind: 'element', name: 'value', type: { ns: 'http://www.w3.org/2001/XMLSchema', local: 'string' }, minOccurs: 1, maxOccurs: 1 },
            { kind: 'element', name: 'child', type: { ns: 'urn:t', local: 'Node' }, minOccurs: 1, maxOccurs: 1 }
          ],
          attributes: []
        },
        '{urn:t}root': {
          kind: 'element',
          name: { ns: 'urn:t', local: 'root' },
          declaredIn: 'mem',
          type: { ns: 'urn:t', local: 'Node' }
        }
      },
      services: [
        {
          name: { ns: 'urn:t', local: 'S' },
          declaredIn: 'mem',
          ports: [
            {
              name: 'P',
              binding: { ns: 'urn:t', local: 'B' },
              soapVersion: '1.1',
              style: 'document',
              operations: [
                {
                  name: 'op',
                  faults: [],
                  input: {
                    message: { ns: 'urn:t', local: 'M' },
                    parts: [{ name: 'parameters', element: { ns: 'urn:t', local: 'root' } }]
                  }
                }
              ]
            }
          ]
        }
      ]
    }
    const port = recursive.services[0].ports[0]
    const xml = generateMessageXml(recursive, port, port.operations[0], 'request')
    expect(xml).toContain('recursive: Node')
    // Guard fires exactly once at the first repeat.
    expect((xml.match(/recursive: Node/g) ?? []).length).toBe(1)
  })
})
