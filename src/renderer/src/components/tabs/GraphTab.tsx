import { useMemo } from 'react'
import { ReactFlow, Background, Controls, type Node, type Edge } from '@xyflow/react'
import dagre from 'dagre'
import '@xyflow/react/dist/style.css'
import { useAppDispatch, useAppState } from '../../state/project'
import type { FileEdge, FileNode } from '../../../../shared/model'

const NODE_W = 220
const NODE_H = 44

const KIND_COLORS: Record<FileNode['kind'], { bg: string; border: string }> = {
  wsdl: { bg: '#3d5a80', border: '#5b9dd9' },
  xsd: { bg: '#4a5d43', border: '#98c379' },
  'embedded-xsd': { bg: '#4a4458', border: '#b294bb' }
}

function layout(fileNodes: FileNode[], fileEdges: FileEdge[]): { nodes: Node[]; edges: Edge[] } {
  const g = new dagre.graphlib.Graph({ multigraph: true })
  g.setGraph({ rankdir: 'LR', nodesep: 30, ranksep: 80 })
  g.setDefaultEdgeLabel(() => ({}))

  // Missing targets of unresolved edges become synthetic nodes.
  const missing = new Map<string, string>()
  for (const e of fileEdges) {
    if (e.to === null && e.location) {
      missing.set(`missing:${e.location}`, e.location)
    }
  }

  for (const n of fileNodes) g.setNode(n.id, { width: NODE_W, height: NODE_H })
  for (const [id] of missing) g.setNode(id, { width: NODE_W, height: NODE_H })
  fileEdges.forEach((e, i) => {
    const to = e.to ?? `missing:${e.location}`
    g.setEdge(e.from, to, {}, `e${i}`)
  })

  dagre.layout(g)

  const nodes: Node[] = fileNodes.map((n) => {
    const pos = g.node(n.id)
    const colors = KIND_COLORS[n.kind]
    return {
      id: n.id,
      position: { x: pos.x - NODE_W / 2, y: pos.y - NODE_H / 2 },
      data: { label: n.label },
      style: {
        width: NODE_W,
        background: colors.bg,
        border: `1px solid ${colors.border}`,
        borderRadius: 6,
        color: '#e4e5ea',
        fontSize: 12,
        padding: '8px 10px'
      }
    }
  })

  for (const [id, label] of missing) {
    const pos = g.node(id)
    nodes.push({
      id,
      position: { x: pos.x - NODE_W / 2, y: pos.y - NODE_H / 2 },
      data: { label: `missing: ${label}` },
      style: {
        width: NODE_W,
        background: 'transparent',
        border: '1px dashed #e06c75',
        borderRadius: 6,
        color: '#e06c75',
        fontSize: 12,
        padding: '8px 10px'
      }
    })
  }

  const edges: Edge[] = fileEdges.map((e, i) => ({
    id: `e${i}`,
    source: e.from,
    target: e.to ?? `missing:${e.location}`,
    label: e.rel,
    labelStyle: { fill: '#9a9daa', fontSize: 10 },
    labelBgStyle: { fill: '#1e1f24' },
    animated: false,
    style: e.unresolved
      ? { stroke: '#e06c75', strokeDasharray: '6 4' }
      : { stroke: '#9a9daa' }
  }))

  return { nodes, edges }
}

export function GraphTab(): React.JSX.Element {
  const { project } = useAppState()
  const dispatch = useAppDispatch()

  const { nodes, edges } = useMemo(
    () => (project ? layout(project.graph.nodes, project.graph.edges) : { nodes: [], edges: [] }),
    [project]
  )

  if (!project) return <></>
  if (nodes.length === 0) return <p className="dim">No WSDL/XSD files to graph.</p>

  return (
    <div className="graph-tab">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        fitView
        colorMode="dark"
        nodesDraggable
        nodesConnectable={false}
        onNodeClick={(_e, node) => {
          if (project.files[node.id]) {
            dispatch({ type: 'select', selection: { kind: 'file', fileId: node.id } })
          }
        }}
        proOptions={{ hideAttribution: true }}
      >
        <Background gap={20} color="#33343c" />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  )
}
