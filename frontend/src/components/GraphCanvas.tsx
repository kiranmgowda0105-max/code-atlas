import { useEffect, useRef, useState } from 'react'
import cytoscape, { type Core, type ElementDefinition, type LayoutOptions } from 'cytoscape'
import fcose from 'cytoscape-fcose'
import dagre from 'cytoscape-dagre'
import svg from 'cytoscape-svg'
import type { CodeGraph } from '../lib/engine/graph'
import type { View } from '../lib/types'
import { EDGE_COLORS, IMPACT, MAP, langName, nodeColor } from '../lib/colors'
import { useTheme } from '../lib/theme'
import { kindWord } from './ui'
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
// Important nodes (many dependents) get larger labels, so when the map is zoomed out
// the minor labels fall under min-zoomed-font-size and drop out first instead of overlapping.
let labelBoost = 1
const LAYOUT_BOOST = 1 // label size assumed while the layout reserves space
const EMPHASIS = ['origin', 'sel', 'hl', 'up', 'down']
const fs = (base: number) => (ele: cytoscape.NodeSingular) => {
  // highlighted nodes never drop below normal size, whatever their importance
  const imp = ele.data('imp') ?? 1
  const k = EMPHASIS.some((c) => ele.hasClass(c)) ? Math.max(1.1, imp) : imp
  return Math.round(base * labelBoost * k * 10) / 10
}
const boostFor = (zoom: number) => Math.min(3, Math.max(1, 0.9 / zoom))
// Built from the active palette (lib/colors), rebuilt when the theme changes.
const buildStyle = (): cytoscape.Stylesheet[] => [
  {
    selector: 'node',
    style: {
      'background-color': 'data(color)',
      'background-opacity': MAP.fillOpacity,
      label: 'data(label)',
      color: MAP.label,
      'font-family': FONT,
      'font-size': fs(12),
      'font-weight': 500,
      'text-valign': 'bottom',
      'text-halign': 'center',
      'text-margin-y': 6,
      'text-outline-color': MAP.halo,
      'text-outline-width': 3,
      'text-outline-opacity': 1,
      'text-wrap': 'ellipsis',
      'text-max-width': (() => `${Math.round(120 * labelBoost)}px`) as unknown as string,
      'min-zoomed-font-size': 7,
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
  { selector: 'node[kind="module"]', style: { shape: 'round-rectangle', 'font-size': fs(13), 'font-weight': 600, color: MAP.strong, 'underlay-shape': 'round-rectangle' } as cytoscape.Css.Node },
  { selector: 'node[kind="system"]', style: { shape: 'round-octagon', 'font-size': fs(14), 'font-weight': 600, color: MAP.strong } as cytoscape.Css.Node },
  {
    selector: ':parent',
    style: {
      shape: 'round-rectangle',
      'background-color': 'data(color)',
      'background-opacity': MAP.groupOpacity,
      'border-color': 'data(color)',
      'border-opacity': 0.5,
      'border-width': 1,
      'border-style': 'dashed',
      padding: '16px',
      // Labels grow as the map zooms out; if boxes sized to fit them they would swell
      // after layout and overlap their neighbours.
      'compound-sizing-wrt-labels': 'exclude',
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
  { selector: 'node.sel', style: { 'border-width': 3, 'border-color': IMPACT.origin, 'underlay-color': IMPACT.origin, 'underlay-opacity': 0.25, 'underlay-padding': 8, color: MAP.selText } as cytoscape.Css.Node },
  { selector: 'node.nbr', style: { 'border-color': MAP.nbr, 'border-width': 2 } },
  { selector: 'node.origin', style: { 'border-width': 4, 'border-color': IMPACT.origin, 'underlay-color': IMPACT.origin, 'underlay-opacity': 0.35, 'underlay-padding': 10, color: MAP.selText, 'font-weight': 600 } as cytoscape.Css.Node },
  { selector: 'node.up', style: { 'border-width': 3, 'border-color': IMPACT.up, 'underlay-color': IMPACT.up, 'underlay-opacity': 0.22, color: MAP.upText } as cytoscape.Css.Node },
  { selector: 'node.down', style: { 'border-width': 3, 'border-color': IMPACT.down, 'underlay-color': IMPACT.down, 'underlay-opacity': 0.2, color: MAP.downText } as cytoscape.Css.Node },
  { selector: 'node.hl', style: { 'border-width': 3, 'border-color': IMPACT.hl, 'underlay-color': IMPACT.hl, 'underlay-opacity': 0.28, color: MAP.hlText } as cytoscape.Css.Node },
  { selector: 'node.pulse', style: { 'underlay-opacity': 0.5, 'underlay-padding': 14 } as cytoscape.Css.Node },
  { selector: 'node.faded', style: { opacity: 0.16 } },
  { selector: 'node.nolabel', style: { 'text-opacity': 0 } },
  { selector: ':parent.sel, :parent.hl, :parent.up, :parent.down, :parent.origin', style: { 'underlay-opacity': 0, 'border-width': 1.5, 'background-opacity': 0.1 } as cytoscape.Css.Node },
  { selector: ':parent.sel', style: { 'border-color': IMPACT.origin } },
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
      color: MAP.edgeLabel,
      'text-background-color': MAP.edgeLabelBg,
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
  { selector: 'edge.sel-edge', style: { opacity: 1, 'line-color': IMPACT.origin, 'target-arrow-color': IMPACT.origin, width: 2.4, 'z-index': 9, label: 'data(ops)' } as cytoscape.Css.Edge },
  { selector: 'edge.faded', style: { opacity: 0.06 } },
  { selector: 'edge.flow', style: { opacity: 1, 'line-style': 'dashed', 'line-dash-pattern': [8, 5], width: 2.8, 'z-index': 10 } as cytoscape.Css.Edge },
  { selector: 'edge.flow-up', style: { 'line-color': IMPACT.up, 'target-arrow-color': IMPACT.up } },
  { selector: 'edge.flow-down', style: { 'line-color': IMPACT.down, 'target-arrow-color': IMPACT.down, label: 'data(ops)' } },
  { selector: 'edge.flow-data', style: { 'line-color': IMPACT.data, 'target-arrow-color': IMPACT.data, label: 'data(ops)' } },
  { selector: 'edge.hl', style: { opacity: 1, 'line-color': IMPACT.hl, 'target-arrow-color': IMPACT.hl, width: 2.6, 'line-style': 'dashed', 'line-dash-pattern': [8, 5] } as cytoscape.Css.Edge },
]

const PRIORITY: [string, number][] = [['origin', 100], ['sel', 90], ['hl', 60], ['up', 55], ['down', 50], ['nbr', 40]]

/**
 * Label decluttering, as on a map: place labels in priority order (selected and impacted
 * first, then by importance) and hide any that would overlap one already placed or would
 * render below a readable size. Runs after every zoom, layout and highlight change.
 */
function declutter(cy: Core) {
  if (cy.destroyed()) return
  const z = cy.zoom()
  const placed: { x1: number; y1: number; x2: number; y2: number }[] = []
  const score = (n: cytoscape.NodeSingular) => {
    let s = (n.data('imp') ?? 1) * 10 + (n.isParent() ? 25 : 0)
    for (const [c, v] of PRIORITY) if (n.hasClass(c)) { s += v; break }
    if (n.hasClass('faded')) s -= 30
    return s
  }
  const nodes = cy.nodes().toArray().sort((a, b) => score(b) - score(a))
  const maxW = parseFloat(String(cy.nodes().first().style('text-max-width'))) || 150
  cy.batch(() => {
    for (const n of nodes) {
      const label: string = n.data('label') ?? ''
      const px = parseFloat(String(n.style('font-size'))) * z
      const lit = PRIORITY.some(([c]) => n.hasClass(c))
      const keep = n.hasClass('origin') || n.hasClass('sel') // always labelled, even if crowded
      if (!label || (px < 9.5 && !lit) || n.hasClass('faded')) { n.addClass('nolabel'); continue }
      const w = Math.min(label.length * px * 0.62, maxW * z) + 8
      const h = px * 1.35
      const bb = n.renderedBoundingBox({ includeLabels: false, includeOverlays: false })
      const cx = (bb.x1 + bb.x2) / 2
      const y1 = n.isParent() ? bb.y1 - h - 4 : bb.y2 + 3
      const box = { x1: cx - w / 2, x2: cx + w / 2, y1, y2: y1 + h }
      const hit = placed.some((o) => box.x1 < o.x2 && box.x2 > o.x1 && box.y1 < o.y2 && box.y2 > o.y1)
      if (hit && !keep) n.addClass('nolabel')
      else {
        placed.push(box)
        n.removeClass('nolabel')
      }
    }
  })
}

/**
 * fcose keeps nodes apart but lets group boxes (module, file, class) overlap. This pass
 * pushes overlapping top-level boxes and free nodes apart along the shorter axis until
 * none overlap, moving each box with everything inside it.
 */
function separateGroups(cy: Core, gap = 18) {
  const roots = cy.nodes().filter((n) => n.parent().empty()).toArray() as cytoscape.NodeSingular[]
  // A box's own bounds are stale right after a layout, so measure what is inside it:
  // the leaves, plus the 16px padding, plus room for the group title on top.
  const items = roots.map((n) => {
    if (!n.isParent()) {
      const bb = n.boundingBox({ includeLabels: false, includeOverlays: false })
      return { n, x1: bb.x1, y1: bb.y1, x2: bb.x2, y2: bb.y2, dx: 0, dy: 0 }
    }
    const bb = n.descendants().filter((d) => !d.isParent()).boundingBox({ includeLabels: false, includeOverlays: false })
    return { n, x1: bb.x1 - 16, y1: bb.y1 - 16 - 22, x2: bb.x2 + 16, y2: bb.y2 + 16, dx: 0, dy: 0 }
  })
  for (let iter = 0; iter < 120; iter++) {
    let moved = false
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j]
        const ox = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1) + gap
        const oy = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1) + gap
        if (ox <= 0 || oy <= 0) continue
        moved = true
        const wa = (a.x2 - a.x1) * (a.y2 - a.y1), wb = (b.x2 - b.x1) * (b.y2 - b.y1)
        const fa = wb / (wa + wb), fb = 1 - fa // the bigger box moves less
        const push = (it: typeof a, x: number, y: number) => { it.x1 += x; it.x2 += x; it.y1 += y; it.y2 += y; it.dx += x; it.dy += y }
        if (ox < oy) {
          const dir = (b.x1 + b.x2) >= (a.x1 + a.x2) ? 1 : -1
          push(a, -dir * ox * fa, 0); push(b, dir * ox * fb, 0)
        } else {
          const dir = (b.y1 + b.y2) >= (a.y1 + a.y2) ? 1 : -1
          push(a, 0, -dir * oy * fa); push(b, 0, dir * oy * fb)
        }
      }
    }
    if (!moved) break
  }
  cy.batch(() => {
    for (const it of items) {
      if (!it.dx && !it.dy) continue
      const leaves = it.n.isParent() ? it.n.descendants().filter((d) => !d.isParent()) : (it.n as unknown as cytoscape.NodeCollection)
      leaves.shift({ x: it.dx, y: it.dy })
    }
  })
}

// Screen space taken by the overlays: breadcrumb and toolbar on top, title block and minimap at the bottom.
const SAFE = { top: 100, bottom: 104 } // top clears the breadcrumb and the impact/highlight strip

/** Fit to elements inside the area the overlays leave free, never zooming past `maxZoom`. */
function fitView(cy: Core, eles: cytoscape.Collection, padding: number, duration = 450, maxZoom = 1.3) {
  if (cy.destroyed() || eles.empty()) return
  const bb = eles.boundingBox()
  const w = cy.width()
  const h = cy.height()
  const top = SAFE.top + padding * 0.5
  const bottom = SAFE.bottom + padding * 0.5
  const z = Math.max(cy.minZoom(), Math.min(maxZoom, (w - 2 * padding) / Math.max(1, bb.w), (h - top - bottom) / Math.max(1, bb.h)))
  const pan = { x: w / 2 - z * (bb.x1 + bb.w / 2), y: top + (h - top - bottom) / 2 - z * (bb.y1 + bb.h / 2) }
  cy.animate({ zoom: z, pan }, { duration, easing: 'ease-out-cubic' })
}

/** Node border: lighter than the fill on the dark ground, darker on the light one. */
function edgeOf(hex: string) {
  const n = parseInt(hex.slice(1), 16)
  const f = MAP.borderMix === 'lighten' ? (c: number) => Math.min(255, Math.round(c + (255 - c) * 0.45)) : (c: number) => Math.round(c * 0.72)
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`
}

function layoutOptions(name: LayoutName, count: number): LayoutOptions {
  if (name === 'hierarchical')
    return { name: 'dagre', rankDir: 'LR', nodeSep: 18, rankSep: 90, edgeSep: 8, animate: false, fit: false } as unknown as LayoutOptions
  if (name === 'concentric')
    return { name: 'concentric', concentric: (n: cytoscape.NodeSingular) => n.data('size'), levelWidth: () => 12, minNodeSpacing: 24, animate: false, fit: false } as unknown as LayoutOptions
  return {
    name: 'fcose',
    quality: count > 250 ? 'draft' : 'default',
    randomize: true,
    // Positions are set at once. Animated layouts queue a position animation on every node,
    // and the style transitions from highlighting can leave those stuck halfway (nodes piled up).
    animate: false,
    fit: false,
    nodeDimensionsIncludeLabels: false,
    idealEdgeLength: () => 80,
    nodeRepulsion: () => 8500,
    edgeElasticity: () => 0.45,
    nestingFactor: 0.5,
    gravity: 0.4,
    gravityCompound: 1.2,
    numIter: 2500,
    packComponents: true,
    tile: true,
    tilingPaddingVertical: 12,
    tilingPaddingHorizontal: 12,
  } as unknown as LayoutOptions
}

export function GraphCanvas(p: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const cyRef = useRef<Core | null>(null)
  const props = useRef(p)
  props.current = p
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null)
  const [cyState, setCyState] = useState<Core | null>(null)
  const theme = useTheme()

  // init once
  useEffect(() => {
    register()
    const cy = cytoscape({
      container: ref.current!,
      style: buildStyle(),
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
    let declutterT = 0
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
    cy.on('viewport layoutstop', () => {
      clearTimeout(declutterT)
      declutterT = window.setTimeout(() => declutter(cy), 90)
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
      png: () => cy.png({ full: true, scale: 2, bg: MAP.ground, output: 'blob-promise' }) as unknown as Promise<Blob>,
      svg: () => (cy as unknown as { svg: (o: object) => string }).svg({ full: true, scale: 1, bg: MAP.ground }),
      center: (id) => {
        if (cy.destroyed()) return
        const n = cy.getElementById(id)
        if (n.nonempty()) fitView(cy, n.closedNeighborhood(), 90, 500, 0.95)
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
          border: edgeOf(color),
          size,
          imp: n.compound ? 1.25 : Math.min(1.45, 0.86 + 0.13 * Math.sqrt(inW.get(n.id) ?? 0) + (n.kind === 'module' || n.kind === 'table' ? 0.12 : 0)),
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
          color: EDGE_COLORS[e.kind] ?? EDGE_COLORS.calls,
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
    // reserve label space at a fixed size; the zoom handler sets the real size after the fit
    labelBoost = LAYOUT_BOOST
    cy.style().update()
    const lay = cy.layout(layoutOptions(layout, count))
    lay.one('layoutstop', () => {
      if (layout === 'force') separateGroups(cy)
      fitView(cy, cy.elements(), 40)
    })
    try {
      lay.run()
    } catch {
      cy.layout({ name: 'cose', animate: false } as LayoutOptions).run()
      fitView(cy, cy.elements(), 50, 0)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.view, p.layout])

  // theme switch: new stylesheet, and node / edge colours from the new palette
  const firstTheme = useRef(true)
  useEffect(() => {
    const cy = cyRef.current
    if (!cy) return
    if (firstTheme.current) { firstTheme.current = false; return }
    cy.batch(() => {
      cy.nodes().forEach((n) => {
        const c = nodeColor(n.data('kind'), n.data('language'), n.data('dataset') ? ['dataset'] : [])
        n.data({ color: c, border: edgeOf(c) })
      })
      cy.edges().forEach((e) => { e.data('color', EDGE_COLORS[e.data('kind')] ?? EDGE_COLORS.calls) })
    })
    cy.style(buildStyle())
  }, [theme])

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
    declutter(cy)
  }, [p.nodeClasses, p.edgeClasses, p.emphasis, p.selected, p.view])

  // when something is emphasised (impact, copilot, cycle), bring it into focus
  useEffect(() => {
    const cy = cyRef.current
    if (!cy || !p.emphasis) return
    const t = setTimeout(() => {
      if (cy.destroyed()) return
      const focus = cy.nodes('.up, .down, .origin, .hl, .nbr').filter((n) => !n.isParent())
      if (focus.nonempty()) fitView(cy, focus, 80, 650, 0.85)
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
            <span>{hn.tags.includes('jcl-step') ? 'job step' : hn.tags.includes('dataset') ? 'dataset' : kindWord(hn.kind)}</span><span>{langName(hn.language)}</span>
            {hn.file && <span className="font-mono text-slate-500">{hn.file.split('/').pop()}{hn.line_start ? `:${hn.line_start}` : ''}</span>}
          </div>
          <div className="mt-0.5 flex gap-3 text-slate-500"><span>{hn.metrics.fan_in} callers</span><span>{hn.metrics.fan_out} calls</span>{hn.loc ? <span>{hn.loc} lines</span> : null}</div>
        </div>
      )}
      <Minimap cy={cyState} />
    </div>
  )
}
