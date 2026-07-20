import * as path from 'node:path'
import { describe, expect, it } from 'vitest'
import { scanProject } from '../src/core/scanner/scan'
import { classifyFiles } from '../src/core/scanner/detect'
import { walkDir } from '../src/core/scanner/walk'

const FIXTURES = path.join(__dirname, 'fixtures')
const CALC_KEY = '{http://example.com/calculator}CalculatorService'

describe('walk + classify', () => {
  it('finds all fixture wsdl/xsd files', () => {
    const { files } = walkDir(FIXTURES)
    const { wsdlXsd, refCandidates } = classifyFiles(files)
    const names = wsdlXsd.map((f) => path.basename(f)).sort()
    expect(names).toEqual(['book.xsd', 'calculator.wsdl', 'common.xsd', 'converter.wsdl', 'library.wsdl'])
    const refNames = refCandidates.map((r) => path.basename(r.file)).sort()
    expect(refNames).toContain('CalculatorClient.java')
    expect(refNames).toContain('app.properties')
  })
})

describe('scanProject over fixtures', () => {
  const project = scanProject(FIXTURES)

  it('discovers all three services', () => {
    expect(project.services.map((s) => s.name.local).sort()).toEqual([
      'CalculatorService',
      'ConverterService',
      'LibraryService'
    ])
  })

  it('ties the Java client annotation to CalculatorService', () => {
    const annotation = project.sourceRefs.find(
      (r) => r.kind === 'annotation' && r.matchedText.includes('@WebServiceClient')
    )
    expect(annotation).toBeDefined()
    expect(annotation!.serviceKey).toBe(CALC_KEY)
    expect(annotation!.confidence).toBe('high')
    expect(path.basename(annotation!.file)).toBe('CalculatorClient.java')
  })

  it('finds the stub-class and wsdl-filename refs', () => {
    expect(project.sourceRefs.some((r) => r.kind === 'stub-class')).toBe(true)
    expect(
      project.sourceRefs.some(
        (r) => r.kind === 'wsdl-filename' && r.matchedText === 'calculator.wsdl'
      )
    ).toBe(true)
  })

  it('discovers the endpoint property and ties it to CalculatorService', () => {
    const endpoint = project.endpoints.find(
      (e) => e.propertyKey === 'calculator.endpoint.url'
    )
    expect(endpoint).toBeDefined()
    expect(endpoint!.url).toBe('http://localhost:8088/calculator')
    expect(endpoint!.serviceKey).toBe(CALC_KEY)
    expect(endpoint!.confidence).toBe('high')
  })

  it('reports stats and the known problems only', () => {
    expect(project.stats.filesWalked).toBeGreaterThan(5)
    expect(project.stats.durationMs).toBeGreaterThanOrEqual(0)
    // Only expected problem: the deliberately broken include in book.xsd
    expect(project.problems).toHaveLength(1)
    expect(project.problems[0].message).toContain('missing-legacy.xsd')
  })

  it('emits progress events through all phases', () => {
    const phases: string[] = []
    scanProject(FIXTURES, (p) => phases.push(p.phase))
    expect(phases[0]).toBe('walking')
    expect(phases).toContain('parsing')
    expect(phases[phases.length - 1]).toBe('done')
  })
})
