import type { SearchHit } from '../types'
import type { CodeGraph } from './graph'

const KIND_BOOST: Record<string, number> = { function: 6, paragraph: 6, class: 8, table: 8, api: 5, file: 4, module: 3, system: 0 }

function subsequence(q: string, s: string) {
  let i = 0
  for (const c of s) if (c === q[i]) i++
  return i === q.length
}

export function score(q: string, label: string): number {
  const l = label.toLowerCase()
  if (l === q) return 100
  if (l.startsWith(q)) return 80
  if (l.includes(q)) return 60
  const words = label.match(/[A-Z]?[a-z]+|[A-Z]+(?![a-z])|\d+/g) ?? []
  const initials = words.map((w) => w[0]).join('').toLowerCase()
  if (initials.startsWith(q)) return 50
  if (q.length >= 3 && subsequence(q, l)) return 25
  return 0
}

export function search(g: CodeGraph, raw: string, limit = 20): SearchHit[] {
  const q = raw.trim().toLowerCase().replace(/\(\)$/, '')
  if (!q) return []
  const hits: [number, SearchHit][] = []
  for (const n of g.nodes.values()) {
    if (!n.parent) continue
    let s = score(q, n.label)
    if (!s && n.id.toLowerCase().includes(q)) s = 20
    if (s) {
      hits.push([s + (KIND_BOOST[n.kind] ?? 0), { id: n.id, label: n.label, display: g.displayName(n.id), kind: n.kind, language: n.language, file: n.file, line: n.line_start, score: s }])
    }
  }
  hits.sort((a, b) => b[0] - a[0] || a[1].label.length - b[1].label.length)
  return hits.slice(0, limit).map((h) => h[1])
}
