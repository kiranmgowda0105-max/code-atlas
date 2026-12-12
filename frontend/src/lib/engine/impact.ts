// Change-impact analysis (mirror of backend/app/graph/impact.py)
import type { ImpactItem, ImpactResult, SuggestedTest } from '../types'
import type { CodeGraph } from './graph'

type Adj = Map<string, [string, string][]>
const DEP = new Set(['calls', 'imports', 'performs', 'copies'])
const adjCache = new WeakMap<CodeGraph, { up: Adj; down: Adj }>()

function add(adj: Adj, a: string, b: string, k: string) {
  const arr = adj.get(a)
  if (arr) arr.push([b, k])
  else adj.set(a, [[b, k]])
}

function adjacency(g: CodeGraph) {
  const hit = adjCache.get(g)
  if (hit) return hit
  const up: Adj = new Map()
  const down: Adj = new Map()
  for (const e of g.edges) {
    const { kind: k, source: s, target: t } = e
    if (k === 'contains') continue
    if (DEP.has(k) || k === 'reads') add(up, t, s, k)
    else if (k === 'writes' || k === 'exposes') add(up, s, t, k)
    if (k === 'exposes') add(down, t, s, k)
    else add(down, s, t, k)
  }
  for (const [id, n] of g.nodes) {
    if (n.language !== 'cobol' || n.kind !== 'file') continue
    const kids = g.children.get(id) ?? []
    for (const c of kids) {
      const outs = g.out.get(c) ?? []
      if (outs.some((e) => e.kind === 'reads')) add(up, c, id, 'shares')
      if (outs.some((e) => e.kind === 'writes')) add(up, id, c, 'shares')
    }
  }
  const res = { up, down }
  adjCache.set(g, res)
  return res
}

function bfs(starts: string[], adj: Adj, depth: number) {
  const dist = new Map<string, number>(starts.map((s) => [s, 0]))
  const parent = new Map<string, string>()
  const trav: { source: string; target: string; kind: string }[] = []
  const q = [...starts]
  while (q.length) {
    const cur = q.shift()!
    if (dist.get(cur)! >= depth) continue
    for (const [nxt, kind] of adj.get(cur) ?? []) {
      trav.push({ source: cur, target: nxt, kind })
      if (!dist.has(nxt)) {
        dist.set(nxt, dist.get(cur)! + 1)
        parent.set(nxt, cur)
        q.push(nxt)
      }
    }
  }
  return { dist, parent, trav }
}

export function impact(g: CodeGraph, nodeId: string, depth = 5): ImpactResult {
  const start = g.node(nodeId)
  depth = Math.max(1, Math.min(depth, 10))
  let starts = [nodeId]
  if (['system', 'module', 'file', 'class'].includes(start.kind)) starts = starts.concat(g.descendants(nodeId))
  const startSet = new Set(starts)
  const { up, down } = adjacency(g)
  const U = bfs(starts, up, depth)
  const D = bfs(starts, down, depth)
  const lab = (id: string) => g.node(id).label
  const sorter = (a: ImpactItem, b: ImpactItem) => a.distance - b.distance || lab(a.id).localeCompare(lab(b.id))
  const upstream: ImpactItem[] = [...U.dist].filter(([n]) => !startSet.has(n)).map(([id, distance]) => ({ id, distance })).sort(sorter)
  const downstream: ImpactItem[] = [...D.dist].filter(([n]) => !startSet.has(n)).map(([id, distance]) => ({ id, distance })).sort(sorter)
  const upIds = upstream.map((u) => u.id)
  const affected_files = [...new Set(upIds.map((n) => g.node(n).file).filter(Boolean) as string[])].sort()
  const modules = new Set(upIds.map((n) => g.moduleOf(n)).filter(Boolean))
  const tables = [...new Set(upIds.filter((n) => g.node(n).kind === 'table').map(lab))].sort()
  const apis = [...new Set(upIds.filter((n) => g.node(n).kind === 'api').map(lab))].sort()
  const languages = [...new Set(upIds.map((n) => g.node(n).language).filter((l) => l !== 'sql' && l !== 'multi'))].sort()

  const startLang = start.language
  const chains: string[][] = []
  for (const n of upIds) {
    const node = g.node(n)
    if (node.kind === 'table' || [startLang, 'multi', 'sql'].includes(node.language) || g.isTest(n)) continue
    const path = [n]
    while (U.parent.has(path[path.length - 1])) path.push(U.parent.get(path[path.length - 1])!)
    path.reverse()
    if (path.some((p) => g.node(p).kind === 'table')) chains.push(path)
  }
  const tcount = (c: string[]) => c.filter((p) => g.node(p).kind === 'table').length
  // most tables crossed first; ties go to chains ending in a batch (COBOL) program, then by label
  const cob = (c: string[]) => (g.node(c[c.length - 1]).language === 'cobol' ? 0 : 1)
  const end = (c: string[]) => lab(c[c.length - 1])
  chains.sort((a, b) => tcount(b) - tcount(a) || a.length - b.length || cob(a) - cob(b) || (end(a) < end(b) ? -1 : end(a) > end(b) ? 1 : 0))
  const picked: string[][] = []
  for (const c of chains) {
    const sig = c.join('|')
    if (picked.some((p) => p.slice(0, c.length).join('|') === sig)) continue
    if (picked.some((p) => g.node(c[c.length - 1]).file === g.node(p[p.length - 1]).file)) continue
    picked.push(c)
    if (picked.length >= 4) break
  }
  const cross_language = picked.map((c) => c.map((id) => ({ id, label: g.displayName(id), language: g.node(id).language, kind: g.node(id).kind })))
  let hops = 0
  for (const [child, par] of U.parent) if (g.node(child).language !== g.node(par).language) hops++
  const written = new Set<string>()
  for (const s of [...startSet, ...upIds]) for (const e of g.out.get(s) ?? []) if (e.kind === 'writes') written.add(e.target)
  const db_writes = written.size
  const nonTable = upIds.filter((n) => g.node(n).kind !== 'table')
  let score = 12 + Math.min(30, 2 * nonTable.length) + Math.min(24, 4 * hops) + Math.min(20, 5 * db_writes) + Math.min(14, 3 * modules.size)
  if (start.metrics.fan_in === 0 && !upIds.length) score = 5
  score = Math.max(0, Math.min(100, score))
  const risk_level = score < 35 ? 'Low' : score < 60 ? 'Medium' : score < 80 ? 'High' : 'Critical'

  const tests: SuggestedTest[] = []
  const seen = new Set<string>()
  for (const n of upIds) {
    if (g.isTest(n) && g.node(n).kind === 'function') {
      const name = g.displayName(n)
      if (!seen.has(name)) {
        seen.add(name)
        tests.push({ name, reason: 'existing test reaches the changed code', node_id: n, kind: 'existing' })
      }
    }
  }
  for (const n of upIds) {
    const node = g.node(n)
    if (node.kind === 'file' && node.language === 'cobol' && !node.tags.includes('copybook')) {
      const name = `Batch regression: run ${node.label.replace(/\.[^.]+$/, '')} on a DB2 snapshot and diff outputs`
      if (!seen.has(name)) {
        seen.add(name)
        tests.push({ name, reason: 'COBOL program consumes changed data', node_id: n, kind: 'batch' })
      }
    }
  }
  for (const t of tables) {
    const langs = [...new Set((g.inc.get(`table:${t}`) ?? []).filter((e) => e.kind === 'writes').map((e) => g.node(e.source).language))].sort()
    tests.push({
      name: langs.length > 1 ? `Data parity check on ${t} (${langs.join(' vs ')} writers)` : `Data contract check on ${t}`,
      reason: 'table written in the impact path',
      node_id: `table:${t}`,
      kind: 'data',
    })
  }
  for (const a of apis) tests.push({ name: `API contract test: ${a}`, reason: 'public endpoint affected', node_id: `api:${a}`, kind: 'api' })
  for (const n of upIds) {
    const node = g.node(n)
    if (node.language === 'python' && node.kind === 'file' && !g.isTest(n))
      tests.push({ name: `pytest ${node.file}`, reason: 'Python module affected', node_id: n, kind: 'unit' })
  }
  if (!tests.some((t) => t.kind === 'existing') && (start.kind === 'function' || start.kind === 'class'))
    tests.unshift({ name: `Add a unit test for ${g.displayName(nodeId)} (none found)`, reason: 'no existing test reaches this code', node_id: nodeId, kind: 'missing' })

  const upSet = new Set([...upIds, ...startSet])
  const downSet = new Set([...downstream.map((d) => d.id), ...startSet])
  const edges: ImpactResult['edges'] = []
  const seenE = new Set<string>()
  for (const e of U.trav) {
    if (upSet.has(e.source) && upSet.has(e.target)) {
      const k = `${e.source}|${e.target}|up`
      if (!seenE.has(k)) {
        seenE.add(k)
        edges.push({ ...e, direction: 'up' })
      }
    }
  }
  for (const e of D.trav) {
    if (downSet.has(e.source) && downSet.has(e.target)) {
      const k = `${e.source}|${e.target}|down`
      if (!seenE.has(k)) {
        seenE.add(k)
        edges.push({ ...e, direction: 'down' })
      }
    }
  }
  return {
    node: nodeId,
    label: g.displayName(nodeId),
    depth,
    upstream,
    downstream,
    edges,
    affected_files,
    modules_affected: modules.size,
    tables_affected: tables,
    apis_affected: apis,
    languages_affected: languages,
    cross_language,
    cross_language_hops: hops,
    db_writes,
    risk_score: score,
    risk_level,
    suggested_tests: tests.slice(0, 8),
    citation: g.cite(nodeId),
  }
}
