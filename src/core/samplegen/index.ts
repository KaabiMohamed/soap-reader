import type { Project } from '../../shared/model'
import { qnameKey } from '../../shared/model'
import { generateMessageXml } from './sample-xml'
import { buildEnvelope, type EnvelopeOptions } from './envelope'

export { generateMessageXml } from './sample-xml'
export { buildEnvelope, escapeXml } from './envelope'

/** Full SOAP envelope sample for one operation, or an error string. */
export function generateSample(
  project: Project,
  serviceKey: string,
  portName: string,
  operationName: string,
  direction: 'request' | 'response',
  envelope: EnvelopeOptions
): { xml: string } {
  const service = project.services.find((s) => qnameKey(s.name) === serviceKey)
  const port = service?.ports.find((p) => p.name === portName)
  const operation = port?.operations.find((o) => o.name === operationName)
  if (!service || !port || !operation) {
    return { xml: `<!-- unknown operation: ${serviceKey} / ${portName} / ${operationName} -->` }
  }
  const payload = generateMessageXml(project, port, operation, direction)
  return { xml: buildEnvelope(payload, envelope) }
}
