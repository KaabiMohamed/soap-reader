/**
 * Classifies files into WSDL / XSD / source / config candidates.
 */
import * as fs from 'node:fs'
import * as path from 'node:path'

/** Files above this size are not content-sniffed or ref-scanned. */
const MAX_SCAN_SIZE = 2 * 1024 * 1024
/** WSDL/XSD files may be larger. */
const MAX_XML_SIZE = 10 * 1024 * 1024

const SOURCE_EXTS = new Set(['.java', '.kt', '.scala', '.cs'])
const CONFIG_EXTS = new Set(['.properties', '.yml', '.yaml', '.json', '.config', '.conf', '.toml'])

const WSDL11_RE = /<(?:[\w.-]+:)?definitions[^>]*schemas\.xmlsoap\.org\/wsdl/
const WSDL20_RE = /<(?:[\w.-]+:)?description[^>]*www\.w3\.org\/ns\/wsdl/
const XSD_RE = /<(?:[\w.-]+:)?schema[^>]*www\.w3\.org\/2001\/XMLSchema/

export interface Classified {
  wsdlXsd: string[]
  /** Source + config files worth scanning for refs/endpoints, with ext. */
  refCandidates: { file: string; ext: string }[]
}

export function classifyFiles(files: string[]): Classified {
  const out: Classified = { wsdlXsd: [], refCandidates: [] }

  for (const file of files) {
    const ext = path.extname(file).toLowerCase()
    if (ext === '.wsdl' || ext === '.xsd') {
      if (sizeOk(file, MAX_XML_SIZE)) out.wsdlXsd.push(file)
      continue
    }
    if (ext === '.xml') {
      if (!sizeOk(file, MAX_XML_SIZE)) continue
      const head = readHead(file, 2048)
      if (head && (WSDL11_RE.test(head) || WSDL20_RE.test(head) || XSD_RE.test(head))) {
        out.wsdlXsd.push(file)
      } else if (sizeOk(file, MAX_SCAN_SIZE)) {
        // Non-schema XML can still hold endpoints (Spring/CXF/WCF configs).
        out.refCandidates.push({ file, ext })
      }
      continue
    }
    if ((SOURCE_EXTS.has(ext) || CONFIG_EXTS.has(ext)) && sizeOk(file, MAX_SCAN_SIZE)) {
      out.refCandidates.push({ file, ext })
    }
  }
  return out
}

function sizeOk(file: string, max: number): boolean {
  try {
    return fs.statSync(file).size <= max
  } catch {
    return false
  }
}

function readHead(file: string, bytes: number): string | null {
  try {
    const fd = fs.openSync(file, 'r')
    try {
      const buf = Buffer.alloc(bytes)
      const read = fs.readSync(fd, buf, 0, bytes, 0)
      return buf.toString('utf8', 0, read)
    } finally {
      fs.closeSync(fd)
    }
  } catch {
    return null
  }
}
