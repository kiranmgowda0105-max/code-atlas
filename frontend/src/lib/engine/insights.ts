// Architecture insights (mirror of backend/app/graph/insights.py)
import type { HotItem, Insights } from '../types'
import type { CodeGraph } from './graph'
import { Representer } from './views'

const ENTRY_TAGS = new Set([
  'Bean', 'Override', 'Scheduled', 'PostConstruct', 'PreDestroy', 'EventListener', 'Test', 'BeforeEach', 'AfterEach',
  'BeforeAll', 'AfterAll', 'ParameterizedTest', 'GetMapping', 'PostMapping', 'PutMapping', 'DeleteMapping',
  'PatchMapping', 'RequestMapping', 'KafkaListener', 'JmsListener', 'entry', 'abstract', 'property', 'staticmethod',
  'classmethod', 'route', 'get', 'post', 'put', 'delete', 'app', 'task', 'fixture', 'cached_property', 'setter',
])
const ENTRY_NAMES = new Set(['main', 'run', 'handler', 'lambda_handler', 'setup', 'teardown', 'toString', 'equals', 'hashCode', 'configure', 'init'])

const cache = new WeakMap<CodeGraph, Insights>()

export function findCycles(g: CodeGraph, limit = 12): Insights['cycles'] {
  const R = new Representer(g, 'class')
  const adj = new Map<string, Set<string>>()
  for (const e of g.edges) {
    if (!['calls', 'imports', 'performs'].includes(e.kind)) continue
    const s = R.rep(e.source)
    const t = R.rep(e.target)
    if (!s || !t || s === t) continue
    if (['table', 'api'].includes(g.node(s).kind) || ['table', 'api'].includes(g.node(t).kind)) continue
    if (g.isTest(s) || g.isTest(t)) continue
    if (!adj.has(s)) adj.set(s, new Set())
    adj.get(s)!.add(t)
  }
  const order = [...new Set([...adj.keys(), ...[...adj.values()].flatMap((v) => [...v])])].sort()
  const idx = new Map(order.map((n, i) => [n, i]))
  const found: string[][] = []
  const seen = new Set<string>()
  for (const s of order) {
    const si = idx.get(s)!
    const stack: [string, string[]][] = [[s, [s]]]
    while (stack.length && found.length < limit) {
      const [cur, path] = stack.pop()!
      for (const nxt of adj.get(cur) ?? []) {
        if (nxt === s && path.length > 1) {
          const key = [...path].sort().join('|')
          if (!seen.has(key)) {
            seen.add(key)
            found.push([...path])
          }
        } else if (!path.includes(nxt) && idx.get(nxt)! > si && path.length < 6) {
          stack.push([nxt, [...path, nxt]])
        }
      }
    }
  }
  return found.map((cyc) => {
    const evidence: Insights['cycles'][number]['evidence'] = []
    cyc.forEach((a, i) => {
      const b = cyc[(i + 1) % cyc.length]
      const e = g.edges.find((e) => ['calls', 'imports', 'performs'].includes(e.kind) && R.rep(e.source) === a && R.rep(e.target) === b)
      if (e) evidence.push({ source: e.source, target: e.target, kind: e.kind, citation: g.cite(e.source) })
    })
    return { nodes: cyc, labels: cyc.map((n) => g.node(n).label), languages: [...new Set(cyc.map((n) => g.node(n).language))].sort(), evidence }
  })
}

export function deadCode(g: CodeGraph): Insights['dead_code'] {
  const out: Insights['dead_code'] = []
  for (const [id, n] of g.nodes) {
    if (n.kind !== 'function' && n.kind !== 'paragraph') continue
    if (g.isTest(id)) continue
    if (ENTRY_NAMES.has(n.label) || n.label.startsWith('__') || n.label.startsWith('test')) continue
    if (n.tags.some((t) => ENTRY_TAGS.has(t)) || n.tags.includes('jcl-step')) continue
    if ((g.inc.get(id) ?? []).some((e) => e.kind === 'calls' || e.kind === 'performs')) continue
    if ((g.out.get(id) ?? []).some((e) => e.kind === 'exposes')) continue
    const p = n.parent ? g.nodes.get(n.parent) : undefined
    if (p?.tags.includes('interface')) continue
    out.push({ id, label: g.displayName(id), language: n.language, loc: n.loc, citation: g.cite(id) })
  }
  return out.sort((a, b) => b.loc - a.loc)
}

export function insights(g: CodeGraph): Insights {
  const hit = cache.get(g)
  if (hit) return hit
  const cycles = findCycles(g)
  const dead = deadCode(g)
  const fns = [...g.nodes.values()].filter((n) => (n.kind === 'function' || n.kind === 'paragraph') && !g.isTest(n.id))
  const tables = [...g.nodes.values()].filter((n) => n.kind === 'table')
  const item = (n: (typeof fns)[number]): HotItem => ({
    id: n.id, label: g.displayName(n.id), language: n.language, fan_in: n.metrics.fan_in, fan_out: n.metrics.fan_out,
    complexity: n.metrics.complexity, loc: n.loc, citation: g.cite(n.id),
  })
  const hotspots = {
    fan_in: [...fns, ...tables].sort((a, b) => b.metrics.fan_in - a.metrics.fan_in).slice(0, 6).map(item),
    fan_out: [...fns].sort((a, b) => b.metrics.fan_out - a.metrics.fan_out).slice(0, 6).map(item),
    complexity: [...fns].sort((a, b) => b.metrics.complexity - a.metrics.complexity).slice(0, 6).map(item),
  }
  // coupling
  const R = new Representer(g, 'module')
  const counts = new Map<string, number>()
  for (const e of g.edges) {
    if (e.kind === 'contains') continue
    const s = R.rep(e.source)
    const t = R.rep(e.target)
    if (!s || !t || s === t) continue
    const sm = g.node(s).kind === 'module' ? s : g.moduleOf(s)
    const tm = g.node(t).kind === 'module' ? t : g.moduleOf(t)
    if (!sm || !tm || sm === tm) continue
    const k = `${sm}|${tm}`
    counts.set(k, (counts.get(k) ?? 0) + (e.weight || 1))
  }
  const mods = [...new Set([...counts.keys()].flatMap((k) => k.split('|')))].sort((a, b) =>
    (g.node(a).language + g.node(a).label).localeCompare(g.node(b).language + g.node(b).label))
  const matrix = mods.map((a) => mods.map((b) => counts.get(`${a}|${b}`) ?? 0))
  // shared tables
  const shared = tables.map((t) => {
    const ins = g.inc.get(t.id) ?? []
    const writers = ins.filter((e) => e.kind === 'writes').map((e) => e.source)
    const readers = ins.filter((e) => e.kind === 'reads').map((e) => e.source)
    const wl = [...new Set(writers.map((w) => g.node(w).language))].sort()
    const rl = [...new Set(readers.map((w) => g.node(w).language))].sort()
    return { id: t.id, label: t.label, writers: writers.map((w) => g.displayName(w)), readers: readers.map((r) => g.displayName(r)), writer_languages: wl, reader_languages: rl, multi_writer: wl.length > 1 }
  }).sort((a, b) => Number(b.multi_writer) - Number(a.multi_writer) || b.writers.length + b.readers.length - a.writers.length - a.readers.length)
  const st = g.stats
  const languages = Object.entries(st.languages).sort((a, b) => b[1] - a[1]).map(([language, files]) => ({ language, files, loc: st.language_loc?.[language] ?? 0 }))
  const totalEdges = Math.max(1, st.edges)
  const lowConf = st.low_confidence_edges ?? 0
  const complexFns = hotspots.complexity.filter((h) => h.complexity > 10)
  const multi = shared.filter((t) => t.multi_writer)
  const penalties = {
    cycles: Math.min(24, 8 * cycles.length),
    dead_code: Math.min(15, 3 * dead.length),
    complexity: Math.min(15, 5 * complexFns.length),
    low_confidence: Math.min(10, Math.round((100 * lowConf) / totalEdges / 5)),
    shared_writes: Math.min(12, 6 * multi.length),
    unresolved: Math.min(6, 2 * st.unresolved_calls),
  }
  const score = Math.max(0, 100 - Object.values(penalties).reduce((a, b) => a + b, 0))
  const res: Insights = {
    cycles,
    dead_code: dead,
    hotspots,
    coupling: { modules: mods.map((m) => ({ id: m, label: g.node(m).label, language: g.node(m).language })), matrix },
    shared_tables: shared,
    languages,
    loc: st.loc,
    health: { score, penalties, grade: score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 55 ? 'C' : 'D' },
    unresolved_calls: st.unresolved_calls,
    dynamic_nodes: [...g.nodes.values()].filter((n) => n.flags.length).map((n) => ({ id: n.id, label: g.displayName(n.id), flags: n.flags, citation: g.cite(n.id) })),
  }
  cache.set(g, res)
  return res
}
