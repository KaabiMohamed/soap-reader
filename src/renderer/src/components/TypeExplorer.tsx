import { useState } from 'react'
import type { Particle, Project, QName, TypeDef } from '../../../shared/model'
import { qnameKey } from '../../../shared/model'

const XSD_NS = 'http://www.w3.org/2001/XMLSchema'

/** Expandable explorer for one type/element declaration. */
export function TypeExplorer({
  project,
  typeKey,
  onNavigate
}: {
  project: Project
  typeKey: string
  onNavigate?: (typeKey: string) => void
}): React.JSX.Element {
  const def = project.types[typeKey]
  if (!def) return <p className="dim">Unknown type: {typeKey}</p>
  return (
    <div className="type-explorer">
      <TypeBody project={project} def={def} path={[typeKey]} onNavigate={onNavigate} />
    </div>
  )
}

function TypeBody({
  project,
  def,
  path,
  onNavigate
}: {
  project: Project
  def: TypeDef
  path: string[]
  onNavigate?: (typeKey: string) => void
}): React.JSX.Element {
  switch (def.kind) {
    case 'element': {
      const target = def.inlineType ?? (def.type ? qnameKey(def.type) : undefined)
      const targetDef = target ? project.types[target] : undefined
      return (
        <div>
          <div className="type-header">
            <span className="type-kind">element</span> <strong>{def.name.local}</strong>
            {def.type && (
              <>
                {' : '}
                <TypeRef q={def.type} project={project} onNavigate={onNavigate} />
              </>
            )}
          </div>
          {targetDef && (
            <TypeBody project={project} def={targetDef} path={[...path, target!]} onNavigate={onNavigate} />
          )}
        </div>
      )
    }
    case 'simple':
      return (
        <div>
          <div className="type-header">
            <span className="type-kind">simpleType</span> <strong>{def.name.local}</strong>
            {def.base && (
              <>
                {' : '}
                <TypeRef q={def.base} project={project} onNavigate={onNavigate} />
              </>
            )}
          </div>
          {def.enumValues && (
            <ul className="enum-list">
              {def.enumValues.map((v) => (
                <li key={v} className="mono">
                  {v}
                </li>
              ))}
            </ul>
          )}
          {def.pattern && (
            <p className="dim">
              pattern: <span className="mono">{def.pattern}</span>
            </p>
          )}
          {def.facets && (
            <p className="dim mono">
              {Object.entries(def.facets)
                .map(([k, v]) => `${k}=${v}`)
                .join(' · ')}
            </p>
          )}
        </div>
      )
    case 'complex':
      return (
        <div>
          <div className="type-header">
            <span className="type-kind">complexType</span> <strong>{def.name.local}</strong>
            {def.base && (
              <>
                {' '}
                <span className="dim">{def.derivation}</span>{' '}
                <TypeRef q={def.base} project={project} onNavigate={onNavigate} />
              </>
            )}
          </div>
          {def.attributes.length > 0 && (
            <ul className="particle-list">
              {def.attributes.map((a) => (
                <li key={a.name}>
                  <span className="attr-marker">@</span>
                  {a.name}
                  {a.type && (
                    <>
                      {' : '}
                      <TypeRef q={a.type} project={project} onNavigate={onNavigate} />
                    </>
                  )}
                  {a.required && <span className="badge">required</span>}
                </li>
              ))}
            </ul>
          )}
          <ParticleList project={project} particles={def.content} path={path} onNavigate={onNavigate} />
        </div>
      )
  }
}

function ParticleList({
  project,
  particles,
  path,
  onNavigate
}: {
  project: Project
  particles: Particle[]
  path: string[]
  onNavigate?: (typeKey: string) => void
}): React.JSX.Element {
  return (
    <ul className="particle-list">
      {particles.map((p, i) => (
        <ParticleRow key={i} project={project} particle={p} path={path} onNavigate={onNavigate} />
      ))}
    </ul>
  )
}

function ParticleRow({
  project,
  particle,
  path,
  onNavigate
}: {
  project: Project
  particle: Particle
  path: string[]
  onNavigate?: (typeKey: string) => void
}): React.JSX.Element {
  const [expanded, setExpanded] = useState(false)

  if (particle.kind === 'any') {
    return (
      <li>
        <span className="dim">any {occursLabel(particle)}</span>
      </li>
    )
  }

  if (particle.kind !== 'element') {
    return (
      <li>
        <span className="group-label">{particle.kind}</span> {occursLabel(particle)}
        {particle.children && (
          <ParticleList project={project} particles={particle.children} path={path} onNavigate={onNavigate} />
        )}
      </li>
    )
  }

  const refKey = particle.ref ? qnameKey(particle.ref) : undefined
  const typeQ = particle.type
  const typeKey = typeQ ? qnameKey(typeQ) : refKey
  const target = typeKey ? project.types[typeKey] : undefined
  const expandable = Boolean(target) && !path.includes(typeKey!)

  return (
    <li>
      {expandable ? (
        <button className="expander" onClick={() => setExpanded(!expanded)}>
          {expanded ? '▾' : '▸'}
        </button>
      ) : (
        <span className="expander-spacer" />
      )}
      {particle.name ?? particle.ref?.local}
      {typeQ && (
        <>
          {' : '}
          <TypeRef q={typeQ} project={project} onNavigate={onNavigate} />
        </>
      )}
      {particle.ref && (
        <>
          {' → '}
          <TypeRef q={particle.ref} project={project} onNavigate={onNavigate} />
        </>
      )}{' '}
      <span className="dim">{occursLabel(particle)}</span>
      {particle.nillable && <span className="badge">nillable</span>}
      {expanded && target && (
        <TypeBody project={project} def={target} path={[...path, typeKey!]} onNavigate={onNavigate} />
      )}
    </li>
  )
}

function TypeRef({
  q,
  project,
  onNavigate
}: {
  q: QName
  project: Project
  onNavigate?: (typeKey: string) => void
}): React.JSX.Element {
  const key = qnameKey(q)
  if (q.ns === XSD_NS || !project.types[key] || !onNavigate) {
    return <span className="mono type-ref">{q.ns === XSD_NS ? `xsd:${q.local}` : q.local}</span>
  }
  return (
    <button className="mono type-ref link" onClick={() => onNavigate(key)}>
      {q.local}
    </button>
  )
}

function occursLabel(p: Particle): string {
  const max = p.maxOccurs === 'unbounded' ? '∞' : p.maxOccurs
  if (p.minOccurs === 1 && p.maxOccurs === 1) return ''
  return `[${p.minOccurs}..${max}]`
}
