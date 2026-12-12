import { useEffect, useRef, useState } from 'react'
import cytoscape, { type Core, type ElementDefinition, type LayoutOptions } from 'cytoscape'
import fcose from 'cytoscape-fcose'
import dagre from 'cytoscape-dagre'
import svg from 'cytoscape-svg'
import type { CodeGraph } from '../lib/engine/graph'
import type { View } from '../lib/types'
import { EDGE_COLORS, langName, nodeColor } from '../lib/colors'
import { Minimap } from './Minimap'

let registered = false
function register() {
  if (registered) return
  cytoscape.use(fcose)
  cytoscape.use(dagre)
  cytoscape.use(svg)
  registered = true
}

export type LayoutName = 'force' | 'hierarchical' | 'concentric'

export interface CanvasApi {
  fit: () => void
  zoom: (factor: number) => void
  png: () => Promise<Blob>
  svg: () => string
  center: (id: string) => void
  cy: () => Core | null
}

interface Props {
  graph: CodeGraph
  view: View
  layout: LayoutName
  selected: string | null
  nodeClasses: Map<string, string[]>
  edgeClasses: Map<string, string[]>
  emphasis: boolean
  origin: { x: number; y: number } | null
  onTap: (id: string) => void
  onDblTap: (id: string, pos: { x: number; y: number }) => void
  onBgTap: () => void
  onReady: (api: CanvasApi) => void
}

const STATE_CLASSES = ['up', 'down', 'origin', 'hl', 'faded', 'sel', 'nbr', 'flow', 'flow-up', 'flow-down', 'flow-data', 'pulse', 'sel-edge']

const FONT = '"IBM Plex Sans", system-ui, sans-serif'

// Labels keep a readable on-screen size: when the map is zoomed out they grow
// (up to 1.8x) instead of shrinking into noise. Updated on zoom, see below.
let labelBoost = 1
const fs = (base: number) => () => Math.round(base * labelBoost * 10) / 10
const boostFor = (zoom: number) => Math.min(1.8, Math.max(1, 0.95 / zoom))
const STYLE: cytoscape.Stylesheet[] = [
  {
    selector: 'node',
    style: {
      'background-color': 'data(color)',
      'background-opacity': 0.9,
      label: 'data(label)',
      color: '#DCE5F0',
      'font-family': FONT,
      'font-size': fs(12),
      'font-weight': 500,
      'text-valign': 'bottom',
      'text-halign': 'center',
      'text-margin-y': 6,
      'text-outline-color': '#0E1D31',
      'text-outline-width': 3,
      'text-outline-opacity': 1,
      'text-wrap': 'ellipsis',
      'text-max-width': (() => `${Math.round(150 * labelBoost)}px`) as unknown as string,
      'min-zoomed-font-size': 8,
      width: 'data(size)',
      height: 'data(size)',
      'border-width': 1.5,
      'border-color': 'data(border)',
      'border-opacity': 1,
      'overlay-opacity': 0,
      'underlay-color': 'data(color)',
      'underlay-opacity': 0,
      'underlay-padding': 6,
      'underlay-shape': 'ellipse',
      'transition-property': 'opacity, border-width, border-color, underlay-opacity, underlay-padding, background-opacity',
      'transition-duration': 260,
    } as cytoscape.Css.Node,
  },
  { selector: 'node[kind="table"]', style: { shape: 'barrel', width: 'data(size)', height: 'data(hsize)', 'underlay-shape': 'round-rectangle' } as cytoscape.Css.Node },
  // flowchart I/O symbol: what a mainframe engineer expects a dataset to look like
  { selector: 'node[?dataset]', style: { shape: 'rhomboid', width: 'data(wsize)', height: 'data(hsize)', 'font-size': fs(11) } as cytoscape.Css.Node },
  { selector: 'node[kind="class"]', style: { shape: 'round-rectangle', 'underlay-shape': 'round-rectangle' } as cytoscape.Css.Node },
  { selector: 'node[?step]', style: { shape: 'round-rectangle', width: 'data(wsize)', height: 'data(hsize)', 'underlay-shape': 'round-rectangle' } as cytoscape.Css.Node },
  { selector: 'node[kind="file"]', style: { shape: 'cut-rectangle', 'underlay-shape': 'round-rectangle' } as cytoscape.Css.Node },
  { selector: 'node[kind="function"]', style: { shape: 'ellipse' } },
  { selector: 'node[kind="paragraph"]', style: { shape: 'hexagon' } },
  { selector: 'node[kind="api"]', style: { shape: 'round-tag', 'font-size': fs(11) } as unknown as cytoscape.Css.Node },
  { selector: 'node[kind="module"]', style: { shape: 'round-rectangle', 'font-size': fs(13), 'font-weight': 600, color: '#EAF0F7', 'underlay-shape': 'round-rectangle' } as cytoscape.Css.Node },
  { selector: 'node[kind="system"]', style: { shape: 'round-octagon', 'font-size': fs(14), 'font-weight': 600, color: '#F5F8FC' } as cytoscape.Css.Node },
  {
    selector: ':parent',
    style: {
      shape: 'round-rectangle',
      'background-color': 'data(color)',
      'background-opacity': 0.06,
      'border-color': 'data(color)',
      'border-opacity': 0.5,
      'border-width': 1,
      'border-style': 'dashed',
      padding: '22px',
      label: 'data(label)',
      'text-valign': 'top',
      'text-halign': 'center',
      'text-margin-y': -7,
      'font-size': fs(12),
      'font-weight': 600,
      color: 'data(border)',
      'text-outline-width': 0,
      'underlay-opacity': 0,
    } as cytoscape.Css.Node,
  },
  { selector: 'node.context', style: { opacity: 0.6, 'border-style': 'dashed' } },
  { selector: 'node.sel', style: { 'border-width': 3, 'border-color': '#5FB4FF', 'underlay-color': '#5FB4FF', 'underlay-opacity': 0.25, 'underlay-padding': 8, color: '#FFFFFF' } as cytoscape.Css.Node },
  { selector: 'node.nbr', style: { 'border-color': '#9CD0FF', 'border-width': 2 } },
  { selector: 'node.origin', style: { 'border-width': 4, 'border-color': '#5FB4FF', 'underlay-color': '#5FB4FF', 'underlay-opacity': 0.35, 'underlay-padding': 10, color: '#fff', 'font-weight': 600 } as cytoscape.Css.Node },
  { selector: 'node.up', style: { 'border-width': 3, 'border-color': '#FF6B5E', 'underlay-color': '#FF6B5E', 'underlay-opacity': 0.22, color: '#FFD3CE' } as cytoscape.Css.Node },
  { selector: 'node.down', style: { 'border-width': 3, 'border-color': '#FFB547', 'underlay-color': '#FFB547', 'underlay-opacity': 0.2, color: '#FFE3B8' } as cytoscape.Css.Node },
  { selector: 'node.hl', style: { 'border-width': 3, 'border-color': '#B49BFF', 'underlay-color': '#B49BFF', 'underlay-opacity': 0.28, color: '#EDE7FF' } as cytoscape.Css.Node },
  { selector: 'node.pulse', style: { 'underlay-opacity': 0.5, 'underlay-padding': 14 } as cytoscape.Css.Node },
  { selector: 'node.faded', style: { opacity: 0.16 } },
  { selector: ':parent.sel, :parent.hl, :parent.up, :parent.down, :parent.origin', style: { 'underlay-opacity': 0, 'border-width': 1.5, 'background-opacity': 0.1 } as cytoscape.Css.Node },
  { selector: ':parent.sel', style: { 'border-color': '#5FB4FF' } },
  { selector: ':parent.faded', style: { opacity: 0.4 } },
  {
    selector: 'edge',
    style: {
      width: 'data(width)',
      'line-color': 'data(color)',
      'target-arrow-color': 'data(color)',
      'target-arrow-shape': 'triangle',
      'arrow-scale': 0.8,
      'curve-style': 'bezier',
      opacity: 0.5,
      'font-family': FONT,
      'font-size': 10,
      'font-weight': 600,
      color: '#EAF0F7',
      'text-background-color': '#13243B',
      'text-background-opacity': 1,
      'text-background-padding': '2px',
      'text-background-shape': 'roundrectangle',
      'transition-property': 'opacity, line-color, width',
      'transition-duration': 240,
    } as cytoscape.Css.Edge,
  },
  { selector: 'edge[conf < 1]', style: { 'line-style': 'dashed', 'line-dash-pattern': [4, 4], opacity: 0.35 } as cytoscape.Css.Edge },
  { selector: 'edge[kind="reads"]', style: { 'line-style': 'dashed', 'line-dash-pattern': [6, 3] } as cytoscape.Css.Edge },
  { selector: 'edge[kind="imports"]', style: { 'line-style': 'dotted' } },
  { selector: 'edge.sel-edge', style: { opacity: 1, 'line-color': '#5FB4FF', 'target-arrow-color': '#5FB4FF', width: 2.4, 'z-index': 9, label: 'data(ops)' } as cytoscape.Css.Edge },
  { selector: 'edge.faded', style: { opacity: 0.06 } },
  { selector: 'edge.flow', style: { opacity: 1, 'line-style': 'dashed', 'line-dash-pattern': [8, 5], width: 2.8, 'z-index': 10 } as cytoscape.Css.Edge },
  { selector: 'edge.flow-up', style: { 'line-color': '#FF6B5E', 'target-arrow-color': '#FF6B5E' } },
  { selector: 'edge.flow-down', style: { 'line-color': '#FFB547', 'target-arrow-color': '#FFB547', label: 'data(ops)' } },
  { selector: 'edge.flow-data', style: { 'line-color': '#4ED19A', 'target-arrow-color': '#4ED19A', label: 'data(ops)' } },
  { selector: 'edge.hl', style: { opacity: 1, 'line-color': '#B49BFF', 'target-arrow-color': '#B49BFF', width: 2.6, 'line-style': 'dashed', 'line-dash-pattern': [8, 5] } as cytoscape.Css.Edge },
]

/** Fit to elements, but never zoom past `maxZoom`: one node must not fill the screen. */
function fitView(cy: Core, eles: cytoscape.Collection, padding: number, duration = 450, maxZoom = 1.3) {
  if (cy.destroyed() || eles.empty()) return
  const bb = eles.boundingBox()
  const w = cy.width()
  const h = cy.height()
  const z = Math.max(cy.minZoom(), Math.min(maxZoom, (w - 2 * padding) / Math.max(1, bb.w), (h - 2 * padding) / Math.max(1, bb.h)))
  const pan = { x: w / 2 - z * (bb.x1 + bb.w / 2), y: h / 2 - z * (bb.y1 + bb.h / 2) }
  cy.animate({ zoom: z, pan }, { duration, easing: 'ease-out-cubic' })
}

function lighten(hex: string) {
  const n = parseInt(hex.slice(1), 16)
  const f = (c: number) => Math.min(255, Math.round(c + (255 - c) * 0.45))
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`
}

function layoutOptions(name: LayoutName, count: number): LayoutOptions {
  if (name === 'hierarchical')
    return { name: 'dagre', rankDir: 'LR', nodeSep: 18, rankSep: 90, edgeSep: 8, animate: true, animationDuration: 650, animationEasing: 'ease-out-cubic', fit: false } as unknown as LayoutOptions
  if (name === 'concentric')
    return { name: 'concentric', concentric: (n: cytoscape.NodeSingular) => n.data('size'), levelWidth: () => 12, minNodeSpacing: 24, animate: true, animationDuration: 650, fit: false } as unknown as LayoutOptions
  return {
    name: 'fcose',
    quality: count > 250 ? 'draft' : 'default',
    randomize: true,
    animate: 'end',
    animationDuration: 750,
    animationEasing: 'ease-out-cubic',
    fit: false,
    nodeDimensionsIncludeLabels: true,
    idealEdgeLength: () => 85,
    nodeRepulsion: () => 9000,
    edgeElasticity: () => 0.4,
    nestingFactor: 0.5,
    gravity: 0.35,
    gravityCompound: 1.2,
    numIter: 2500,
    packComponents: true,
    tile: true,
    tilingPaddingVertical: 20,
    tilingPaddingHorizontal: 20,
  } as unknown as LayoutOptions
}

export function GraphCanvas(p: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const cyRef = useRef<Core | null>(null)
  const props = useRef(p)
  props.current = p
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null)
  const [cyState, setCyState] = useState<Core | null>(null)

  // init once
  useEffect(() => {
    register()
    const cy = cytoscape({
      container: ref.current!,
      style: STYLE,
      minZoom: 0.12,
      maxZoom: 3.5,
      boxSelectionEnabled: false,
      autoungrabify: false,
      pixelRatio: 'auto',
    })
    cyRef.current = cy
    setCyState(cy)
    if (import.meta.env.DEV) (window as unknown as { __cy: Core }).__cy = cy
    cy.on('tap', 'node', (e) => {
      if (e.target.isParent() && e.target.data('compound')) props.current.onTap(e.target.id())
      else props.current.onTap(e.target.id())
    })
    cy.on('dbltap', 'node', (e) => props.current.onDblTap(e.target.id(), e.target.position()))
    cy.on('tap', (e) => {
      if (e.target === cy) props.current.onBgTap()
    })
    cy.on('mouseover', 'node', (e) => {
      const n = e.target
      if (n.isParent()) return
      const pos = n.renderedPosition()
      setHover({ id: n.id(), x: pos.x, y: pos.y - n.renderedOuterHeight() / 2 })
    })
    cy.on('mouseout', 'node', () => setHover(null))
    cy.on('pan zoom', () => setHover(null))
    let labelRaf = 0
    cy.on('zoom', () => {
      cancelAnimationFrame(labelRaf)
      labelRaf = requestAnimationFrame(() => {
        const next = Math.round(boostFor(cy.zoom()) * 20) / 20
        if (next !== labelBoost) {
          labelBoost = next
          cy.style().update()
        }
      })
    })

    // animated dashed "flow" edges + pulsing impact nodes
    let raf = 0
    let offset = 0
    let frame = 0
    const loop = () => {
      frame++
      if (frame % 2 === 0) {
        const flows = cy.$('edge.flow, edge.hl')
        if (flows.nonempty()) {
          offset = (offset - 1.2) % 1000
          flows.style('line-dash-offset', offset)
        }
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    const pulse = setInterval(() => {
      const ns = cy.$('node.up, node.origin, node.hl')
      if (ns.nonempty()) ns.toggleClass('pulse')
    }, 700)

    props.current.onReady({
      fit: () => fitView(cy, cy.elements(), 50),
      zoom: (f) => cy.animate({ zoom: { level: cy.zoom() * f, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } } }, { duration: 220 }),
      png: () => cy.png({ full: true, scale: 2, bg: '#0E1D31', output: 'blob-promise' }) as unknown as Promise<Blob>,
      svg: () => (cy as unknown as { svg: (o: object) => string }).svg({ full: true, scale: 1, bg: '#0E1D31' }),
      center: (id) => {
        if (cy.destroyed()) return
        const n = cy.getElementById(id)
        if (n.nonempty()) cy.animate({ center: { eles: n }, zoom: Math.min(1.6, Math.max(cy.zoom(), 1.05)) }, { duration: 500, easing: 'ease-out-cubic' })
      },
      cy: () => cyRef.current,
    })
    return () => {
      cancelAnimationFrame(raf)
      clearInterval(pulse)
      cy.destroy()
      cyRef.current = null
    }
  }, [])

  // rebuild elements when the view/layout changes
  useEffect(() => {
    const cy = cyRef.current
    if (!cy) return
    const { view, layout, origin } = p
    const compound = layout === 'force'
    const inW = new Map<string, number>()
    for (const e of view.edges) inW.set(e.target, (inW.get(e.target) ?? 0) + (e.weight || 1))
    const els: ElementDefinition[] = []
    const ids = new Set(view.nodes.map((n) => n.id))
    for (const n of view.nodes) {
      if (n.compound && !compound) continue
      const color = nodeColor(n.kind, n.language, n.tags)
      const dataset = n.kind === 'table' && n.tags.includes('dataset')
      const step = n.tags.includes('jcl-step')
      const base = n.kind === 'module' ? 36 : n.kind === 'system' ? 50 : n.kind === 'table' ? 34 : n.kind === 'api' ? 22 : 24
      const size = Math.min(76, base + 7 * Math.sqrt(inW.get(n.id) ?? 0))
      const label = n.kind === 'file' && n.language === 'cobol' ? n.label.replace(/\.[^.]+$/, '') : n.label
      els.push({
        group: 'nodes',
        data: {
          id: n.id,
          label: label.length > 34 ? label.slice(0, 32) + '…' : label,
          kind: n.kind,
          language: n.language,
          color,
          border: lighten(color),
          size,
          hsize: dataset || step ? size * 0.7 : size * 0.82,
          wsize: dataset || step ? size * 1.5 : size,
          dataset,
          step,
          compound: !!n.compound,
          parent: compound && n.display_parent && ids.has(n.display_parent) ? n.display_parent : undefined,
        },
        classes: n.context ? 'context' : '',
      })
    }
    for (const e of view.edges) {
      els.push({
        group: 'edges',
        data: {
          id: `${e.source}|${e.target}|${e.kind}`,
          source: e.source,
          target: e.target,
          kind: e.kind,
          conf: e.confidence,
          color: EDGE_COLORS[e.kind] ?? '#7F97B4',
          ops: e.ops ?? '',
          width: Math.min(5, 1 + Math.log2(1 + (e.weight || 1)) * 0.7),
        },
      })
    }
    cy.stop()
    cy.elements().stop()
    cy.batch(() => {
      cy.elements().remove()
      cy.add(els)
    })
    const center = origin ?? { x: (cy.width() / 2 - cy.pan().x) / cy.zoom(), y: (cy.height() / 2 - cy.pan().y) / cy.zoom() }
    cy.nodes().forEach((n) => {
      if (!n.isParent()) n.position({ x: center.x + (Math.random() - 0.5) * 60, y: center.y + (Math.random() - 0.5) * 60 })
    })
    const count = cy.nodes().length
    if (count === 0) return
    const lay = cy.layout(layoutOptions(layout, count))
    lay.one('layoutstop', () => fitView(cy, cy.elements(), 50))
    try {
      lay.run()
    } catch {
      cy.layout({ name: 'cose', animate: false } as LayoutOptions).run()
      fitView(cy, cy.elements(), 50, 0)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.view, p.layout])

  // state classes (impact / highlight / selection)
  useEffect(() => {
    const cy = cyRef.current
    if (!cy) return
    const { nodeClasses, edgeClasses, emphasis, selected } = p
    cy.batch(() => {
      cy.elements().removeClass(STATE_CLASSES.join(' '))
      cy.edges().removeStyle('line-dash-offset')
      cy.nodes().forEach((n) => {
        const cls = nodeClasses.get(n.id())
        if (cls?.length) n.addClass(cls.join(' '))
        else if (emphasis && !n.isParent()) n.addClass('faded')
      })
      cy.edges().forEach((e) => {
        const cls = edgeClasses.get(e.id())
        if (cls?.length) e.addClass(cls.join(' '))
        else if (emphasis) e.addClass('faded')
      })
      if (selected) {
        const n = cy.getElementById(selected)
        if (n.nonempty()) {
          n.addClass('sel')
          if (!emphasis) {
            n.connectedEdges().addClass('sel-edge')
            n.neighborhood('node').addClass('nbr')
          }
        }
      }
    })
  }, [p.nodeClasses, p.edgeClasses, p.emphasis, p.selected, p.view])

  // when something is emphasised (impact, copilot, cycle), bring it into focus
  useEffect(() => {
    const cy = cyRef.current
    if (!cy || !p.emphasis) return
    const t = setTimeout(() => {
      if (cy.destroyed()) return
      const focus = cy.nodes('.up, .down, .origin, .hl, .nbr').filter((n) => !n.isParent())
      if (focus.nonempty()) fitView(cy, focus, 80, 650, 1.2)
    }, 950)
    return () => clearTimeout(t)
  }, [p.nodeClasses, p.emphasis])

  const hn = hover ? p.graph.nodes.get(hover.id) : undefined
  return (
    <div className="relative h-full w-full">
      <div ref={ref} className="absolute inset-0" />
      {hn && hover && (
        <div className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full rounded-md border border-rule bg-ink-800 px-2.5 py-1.5 text-[12px] shadow-float" style={{ left: hover.x, top: hover.y - 8 }}>
          <div className="font-medium text-white">{p.graph.displayName(hn.id)}</div>
          <div className="mt-0.5 flex items-center gap-2 text-slate-400">
            <span>{hn.tags.includes('jcl-step') ? 'job step' : hn.tags.includes('dataset') ? 'dataset' : hn.kind}</span><span>{langName(hn.language)}</span>
            {hn.file && <span className="font-mono text-slate-500">{hn.file.split('/').pop()}{hn.line_start ? `:${hn.line_start}` : ''}</span>}
          </div>
          <div className="mt-0.5 text-slate-500">fan-in {hn.metrics.fan_in} · fan-out {hn.metrics.fan_out}{hn.loc ? ` · ${hn.loc} loc` : ''}</div>
        </div>
      )}
      <Minimap cy={cyState} />
    </div>
  )
}
