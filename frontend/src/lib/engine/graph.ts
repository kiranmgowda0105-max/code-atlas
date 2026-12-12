// Client-side mirror of backend/app/graph/model.py. Lets the whole workspace run
// without the backend (offline demo mode) and keeps view computation instant.
import type { Citation, GEdge, GNode, GraphData } from '../types'

export class CodeGraph {
  id: string
  name: string
  data: GraphData
  nodes = new Map<string, GNode>()
  edges: GEdge[]
  children = new Map<string, string[]>()
  out = new Map<string, GEdge[]>()
  inc = new Map<string, GEdge[]>()
  private ancCache = new Map<string, string[]>()

  constructor(data: GraphData) {
    this.data = data
    this.id = data.analysis_id
    this.name = data.stats.name
    this.edges = data.edges
    for (const n of data.nodes) this.nodes.set(n.id, n)
    for (const n of data.nodes) {
      if (n.parent) {
        const arr = this.children.get(n.parent) ?? []
        arr.push(n.id)
        this.children.set(n.parent, arr)
      }
    }
    for (const e of data.edges) {
      if (e.kind === 'contains') continue
      push(this.out, e.source, e)
      push(this.inc, e.target, e)
    }
  }

  get stats() {
    return this.data.stats
  }

  node(id: string): GNode {
    return this.nodes.get(id)!
  }

  ancestors(id: string): string[] {
    const hit = this.ancCache.get(id)
    if (hit) return hit
    const chain: string[] = []
    const seen = new Set<string>()
    let cur: string | null | undefined = id
    while (cur && this.nodes.has(cur) && !seen.has(cur)) {
      seen.add(cur)
      chain.push(cur)
      cur = this.nodes.get(cur)!.parent
    }
    this.ancCache.set(id, chain)
    return chain
  }

  descendants(id: string): string[] {
    const out: string[] = []
    const stack = [...(this.children.get(id) ?? [])]
    while (stack.length) {
      const c = stack.pop()!
      out.push(c)
      stack.push(...(this.children.get(c) ?? []))
    }
    return out
  }

  ancestorOfKind(id: string, kinds: string[]): string | null {
    for (const a of this.ancestors(id)) if (kinds.includes(this.node(a).kind)) return a
    return null
  }

  moduleOf(id: string): string | null {
    return this.ancestorOfKind(id, ['module'])
  }

  isTest(id: string): boolean {
    const m = this.moduleOf(id)
    return !!m && this.node(m).tags.includes('tests')
  }

  displayName(id: string): string {
    const n = this.nodes.get(id)
    if (!n) return id
    if (n.kind === 'function' || n.kind === 'paragraph') {
      const p = n.parent ? this.nodes.get(n.parent) : undefined
      if (p && (p.kind === 'class' || p.kind === 'file')) {
        const pl = p.kind === 'file' ? p.label.replace(/\.[^.]+$/, '') : p.label
        return `${pl}.${n.label}`
      }
    }
    if (n.kind === 'file' && n.language === 'cobol') return n.label.replace(/\.[^.]+$/, '')
    return n.label
  }

  cite(id: string, line?: number | null): Citation | null {
    const n = this.nodes.get(id)
    if (!n || !n.file) return null
    const ln = line || n.line_start || 1
    return { file: n.file, line: ln, node_id: id, label: `${n.file.split('/').pop()}:${ln}` }
  }

  /** Smallest node in `file` whose line range contains `line`. */
  nodeAtLine(file: string, line: number): string | null {
    let best: GNode | null = null
    for (const n of this.nodes.values()) {
      if (n.file !== file || !n.line_start || !n.line_end) continue
      if (n.kind === 'api') continue
      if (line < n.line_start || line > n.line_end) continue
      if (!best || n.line_end - n.line_start < best.line_end! - best.line_start!) best = n
    }
    return best?.id ?? null
  }

  fileNode(path: string): string | null {
    for (const n of this.nodes.values()) if (n.kind === 'file' && n.file === path) return n.id
    return null
  }
}

function push<K, V>(m: Map<K, V[]>, k: K, v: V) {
  const arr = m.get(k)
  if (arr) arr.push(v)
  else m.set(k, [v])
}
