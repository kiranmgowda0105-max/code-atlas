// Semantic zoom (mirror of backend/app/graph/views.py)
import type { GEdge, Level, View, ViewNode } from '../types'
import type { CodeGraph } from './graph'

export const LEVELS: Level[] = ['system', 'module', 'class', 'function']

function hasChildKind(g: CodeGraph, id: string, kinds: string[]) {
  return (g.children.get(id) ?? []).some((c) => kinds.includes(g.node(c).kind))
}

export function isVisible(g: CodeGraph, id: string, level: Level): boolean {
  const n = g.node(id)
  const k = n.kind
  if (level === 'system') return k === 'system' && !!n.parent
  if (level === 'module') {
    if (k === 'table') return true
    if (k !== 'module') return false
    // a module that only holds DDL is represented by its tables
    return g.descendants(id).some((d) => {
      const dn = g.node(d)
      return dn.kind !== 'table' && !(dn.kind === 'file' && hasChildKind(g, d, ['table']) && !hasChildKind(g, d, ['class', 'function', 'paragraph']))
    })
  }
  if (level === 'class') {
    if (k === 'table' || k === 'api') return true
    if (k === 'class') return g.nodes.get(n.parent ?? '')?.kind === 'file'
    if (k === 'file') return !hasChildKind(g, id, ['class', 'table']) || hasChildKind(g, id, ['function', 'paragraph'])
    return false
  }
  if (k === 'function' || k === 'paragraph' || k === 'table' || k === 'api') return true
  if (k === 'class' || k === 'file') return !(g.children.get(id) ?? []).length
  return false
}

export class Representer {
  private cache = new Map<string, string | null>()
  constructor(private g: CodeGraph, private level: Level) {}
  rep(id: string): string | null {
    if (this.cache.has(id)) return this.cache.get(id)!
    let r: string | null = null
    for (const a of this.g.ancestors(id)) {
      if (isVisible(this.g, a, this.level)) {
        r = a
        break
      }
    }
    this.cache.set(id, r)
    return r
  }
}

export function displayParent(g: CodeGraph, id: string, level: Level): string | null {
  const kinds: Record<Level, string[]> = { system: [], module: ['system'], class: ['module'], function: ['class', 'file'] }
  const ks = kinds[level]
  if (!ks.length) return null
  for (const a of g.ancestors(id).slice(1)) {
    const n = g.node(a)
    if (ks.includes(n.kind) && n.parent) return a
  }
  return null
}

export function aggregate(g: CodeGraph, level: Level, focus: string | null = null): View {
  const R = new Representer(g, level)
  const visible: string[] = []
  for (const id of g.nodes.keys()) if (isVisible(g, id, level)) visible.push(id)
  const agg = new Map<string, GEdge>()
  for (const e of g.edges) {
    if (e.kind === 'contains') continue
    const s = R.rep(e.source)
    const t = R.rep(e.target)
    if (!s || !t || s === t) continue
    const key = `${s}|${t}|${e.kind}`
    const ex = agg.get(key)
    if (ex) {
      ex.weight += e.weight || 1
      ex.confidence = Math.max(ex.confidence, e.confidence)
    } else agg.set(key, { source: s, target: t, kind: e.kind, confidence: e.confidence, weight: e.weight || 1 })
  }
  let keep = new Set(visible)
  const context = new Set<string>()
  if (focus && g.nodes.has(focus)) {
    let inner = new Set(visible.filter((v) => g.ancestors(v).includes(focus)))
    if (!inner.size && isVisible(g, focus, level)) inner = new Set([focus])
    for (const e of agg.values()) {
      if (inner.has(e.source) && !inner.has(e.target)) context.add(e.target)
      else if (inner.has(e.target) && !inner.has(e.source)) context.add(e.source)
    }
    keep = new Set([...inner, ...context])
  }
  const edges = [...agg.values()].filter((e) => keep.has(e.source) && keep.has(e.target))
  const nodes: ViewNode[] = []
  const parents = new Set<string>()
  for (const id of keep) {
    const dp = displayParent(g, id, level)
    nodes.push({ ...g.node(id), display_parent: dp, context: context.has(id) })
    if (dp) parents.add(dp)
  }
  for (const p of parents) nodes.push({ ...g.node(p), display_parent: null, compound: true })
  return { level, focus, nodes, edges }
}

/** Level at which a node's children become visible when drilling into it. */
export function drillLevel(kind: string, isRoot: boolean): Level | null {
  if (isRoot) return 'system'
  if (kind === 'system') return 'module'
  if (kind === 'module') return 'class'
  if (kind === 'class' || kind === 'file') return 'function'
  return null
}

/** Level at which the node itself is visible as a node. */
export function levelOf(kind: string): Level {
  if (kind === 'system') return 'system'
  if (kind === 'module') return 'module'
  if (kind === 'class' || kind === 'file') return 'class'
  return 'function'
}
