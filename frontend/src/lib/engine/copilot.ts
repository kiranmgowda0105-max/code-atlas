// Offline copilot: same graph-grounded algorithm as backend/app/ai/copilot.py.
// Every claim is generated from graph facts and carries a [file:line] citation.
import type { Answer, Citation, GEdge } from '../types'
import type { CodeGraph } from './graph'
import { impact } from './impact'
import { insights } from './insights'
import { langName as L } from '../colors'

const STOP = new Set(('what which where when why how who the this that these those code system change changes changed break breaks table tables flow batch explain show does with from into nightly for and are is if i a an of to in on it me new developer summarize summary circular dependencies dependency writes write reads read calls call called uses use used function method class module file files happen happens would will can could should about tell give list all any do my we our be there dead unused risk impact safe').split(' '))
const KIND_RANK: Record<string, number> = { function: 0, paragraph: 0, table: 1, class: 2, api: 3, file: 4, module: 5, system: 6 }

class Ctx {
  citations = new Map<string, Citation>()
  highlight: string[] = []
  constructor(public g: CodeGraph) {}
  cite(id: string, line?: number | null): string {
    const c = this.g.cite(id, line)
    if (!c) return ''
    if (!this.citations.has(c.label)) this.citations.set(c.label, c)
    return ` [${c.label}]`
  }
  hl(...ids: (string | undefined | null)[]) {
    for (const i of ids) if (i && this.g.nodes.has(i) && !this.highlight.includes(i)) this.highlight.push(i)
  }
  name(id: string) {
    return '`' + this.g.displayName(id) + '`'
  }
}

export function extractEntities(g: CodeGraph, question: string, focus?: string | null): string[] {
  const tokens = question.match(/[A-Za-z_][\w-]*(?:\.[A-Za-z_][\w-]*)*/g) ?? []
  const byLabel = new Map<string, string[]>()
  const addL = (k: string, id: string) => {
    const arr = byLabel.get(k)
    if (arr) arr.push(id)
    else byLabel.set(k, [id])
  }
  for (const [id, n] of g.nodes) {
    if (!n.parent) continue
    addL(n.label.toLowerCase(), id)
    if (n.kind === 'file' && n.label.includes('.')) addL(n.label.replace(/\.[^.]+$/, '').toLowerCase(), id)
  }
  const found: string[] = []
  for (const tok of tokens) {
    const low = tok.toLowerCase()
    if (STOP.has(low) || tok.length < 3) continue
    let cands: string[] = []
    if (tok.includes('.')) {
      const i = tok.lastIndexOf('.')
      const owner = tok.slice(0, i).toLowerCase()
      const member = tok.slice(i + 1).toLowerCase()
      for (const id of byLabel.get(member) ?? []) {
        const p = g.nodes.get(g.node(id).parent ?? '')
        if (p && p.label.toLowerCase().startsWith(owner)) cands.push(id)
      }
      if (!cands.length) cands = byLabel.get(low) ?? byLabel.get(member) ?? []
    } else {
      cands = [...(byLabel.get(low) ?? [])]
      const exact = cands.filter((c) => g.node(c).label === tok || g.node(c).label.replace(/\.[^.]+$/, '') === tok)
      if (exact.length) cands = exact
    }
    if (!cands.length && tok.length >= 6) {
      for (const [lab, ids] of byLabel) if (lab.includes(low)) cands.push(...ids)
      cands = cands.slice(0, 3)
    }
    cands.sort((a, b) => (KIND_RANK[g.node(a).kind] ?? 9) - (KIND_RANK[g.node(b).kind] ?? 9))
    for (const c of cands.slice(0, 3)) if (!found.includes(c)) found.push(c)
  }
  if (!found.length && focus && g.nodes.has(focus)) found.push(focus)
  return found
}

export function detectIntent(q: string, entities: string[], g: CodeGraph): string {
  const l = q.toLowerCase()
  if (/circular|cycle/.test(l)) return 'cycles'
  if (/dead code|unused|never called|unreferenced|dead/.test(l)) return 'dead'
  if (/summar|overview|new developer|onboard|architecture|at a glance|what does this (system|repo|codebase)/.test(l)) return 'summary'
  if (/break|impact|affect|if i (change|modify|edit|refactor)|safe to|risk|ripple/.test(l)) return entities.length ? 'impact' : 'summary'
  const tables = entities.filter((e) => g.node(e).kind === 'table')
  if (tables.length && /writ|updat|insert|modif|read|touch|use|access/.test(l)) return 'table'
  if (/batch|nightly|cobol|jcl|job/.test(l)) return 'batch'
  if (/who calls|callers|called by|used by|where is .* used|depends on/.test(l) && entities.length) return 'callers'
  if (entities.length) return 'explain'
  return 'summary'
}

function edgeLine(g: CodeGraph, s: string, t: string): number | null {
  for (const e of g.out.get(s) ?? []) if (e.target === t && e.line) return e.line
  for (const e of g.out.get(t) ?? []) if (e.target === s && e.line) return e.line
  return null
}

function impactAnswer(c: Ctx, nid: string): string {
  const g = c.g
  const r = impact(g, nid, 5)
  c.hl(nid, ...r.upstream.map((u) => u.id))
  const out = [`### What breaks if you change ${c.name(nid)}${c.cite(nid)}`, '']
  const langs = r.languages_affected
  out.push(
    `**Risk ${r.risk_score}/100 (${r.risk_level}).** The change ripples to **${r.upstream.length} elements** in **${r.modules_affected} modules** and **${r.affected_files.length} files**` +
      (langs.length ? `, across **${langs.map(L).join(', ')}**` : '') +
      (r.tables_affected.length ? `, touching tables **${r.tables_affected.join(', ')}**.` : '.'),
  )
  const direct = r.upstream.filter((u) => u.distance === 1 && !['table', 'api'].includes(g.node(u.id).kind)).map((u) => u.id)
  if (direct.length) {
    out.push('', '**Direct dependents**')
    for (const d of direct.slice(0, 8)) out.push(`- ${c.name(d)}${c.cite(d, edgeLine(g, d, nid))}`)
  }
  const writes = (g.out.get(nid) ?? []).filter((e) => e.kind === 'writes')
  if (r.cross_language.length || writes.length) {
    out.push('', '**Cross-language data flow**')
    let step = 1
    for (const e of writes) out.push(`${step++}. ${c.name(nid)} **writes** \`${g.node(e.target).label}\`${c.cite(nid, e.line)}`)
    const shown = new Set<string>()
    for (const chain of r.cross_language) {
      for (let i = 1; i < chain.length; i++) {
        const a = chain[i - 1].id
        const b = chain[i].id
        if (shown.has(a + '|' + b)) continue
        shown.add(a + '|' + b)
        const na = g.node(a)
        const nb = g.node(b)
        if (na.kind === 'table') out.push(`${step++}. ${c.name(b)} (${L(nb.language)}) **reads** \`${na.label}\`${c.cite(b, edgeLine(g, b, a))}`)
        else if (nb.kind === 'table') {
          if (a === nid) continue
          out.push(`${step++}. ${c.name(a)} **writes** \`${nb.label}\`${c.cite(a, edgeLine(g, a, b))}`)
        } else if (na.kind === 'file' && nb.parent === a) continue
        else if (nb.kind === 'file' && na.parent === b) continue
        else out.push(`${step++}. ${c.name(b)} depends on ${c.name(a)}${c.cite(b, edgeLine(g, b, a))}`)
      }
    }
    if (r.cross_language.length) {
      const longest = r.cross_language[0]
      const pretty = longest
        .filter((s, i) => !(s.kind === 'file' && i !== 0 && i !== longest.length - 1))
        .map((s) => (s.kind === 'table' ? s.label : `${s.label} (${L(s.language)})`))
        .join(' → ')
      out.push('', `> Path: ${pretty}`)
    }
  }
  if (r.apis_affected.length) {
    out.push('', '**Public APIs affected**')
    for (const a of r.apis_affected) out.push(`- \`${a}\`${c.cite(`api:${a}`)}`)
  }
  if (r.suggested_tests.length) {
    out.push('', '**Run these before merging**')
    for (const t of r.suggested_tests.slice(0, 6)) out.push(`- ${t.name}${t.kind === 'existing' ? c.cite(t.node_id) : ''}`)
  }
  return out.join('\n')
}

function explainAnswer(c: Ctx, nid: string, focusCallers = false): string {
  const g = c.g
  const n = g.node(nid)
  c.hl(nid)
  const kindWord: Record<string, string> = { function: 'method/function', paragraph: 'COBOL paragraph', table: 'database table', class: 'class', file: 'file', module: 'module', api: 'REST endpoint', system: 'subsystem' }
  const out = [`### ${c.name(nid)}${c.cite(nid)}`, '']
  let desc = `${c.name(nid)} is a **${L(n.language)} ${kindWord[n.kind] ?? n.kind}**`
  if (n.signature) desc += ` (\`${n.signature}\`)`
  if (n.parent && g.nodes.has(n.parent) && !['module', 'system'].includes(n.kind)) desc += ` in ${c.name(n.parent)}`
  out.push(desc + `, ${n.loc} lines, complexity ${n.metrics.complexity}.`)
  const inc = g.inc.get(nid) ?? []
  const outs = g.out.get(nid) ?? []
  if (n.kind === 'table') {
    const writers = inc.filter((e) => e.kind === 'writes')
    const readers = inc.filter((e) => e.kind === 'reads')
    c.hl(...writers.map((e) => e.source), ...readers.map((e) => e.source))
    if (writers.length) out.push('', `**Written by (${writers.length})**`, ...writers.map((e) => `- ${c.name(e.source)} (${L(g.node(e.source).language)})${c.cite(e.source, e.line)}`))
    if (readers.length) out.push('', `**Read by (${readers.length})**`, ...readers.map((e) => `- ${c.name(e.source)} (${L(g.node(e.source).language)})${c.cite(e.source, e.line)}`))
    return out.join('\n')
  }
  const dep = (e: GEdge) => ['calls', 'performs', 'imports', 'copies'].includes(e.kind)
  const callers = inc.filter(dep)
  const callees = outs.filter(dep)
  const data = outs.filter((e) => e.kind === 'reads' || e.kind === 'writes')
  const apis = outs.filter((e) => e.kind === 'exposes')
  c.hl(...callers.map((e) => e.source), ...[...callees, ...data, ...apis].map((e) => e.target))
  if (apis.length) out.push('', '**Exposed as** ' + apis.map((e) => `\`${g.node(e.target).label}\``).join(', '))
  out.push('', `**Called by (${callers.length})**`)
  if (callers.length) out.push(...callers.slice(0, 10).map((e) => `- ${c.name(e.source)}${c.cite(e.source, e.line)}`))
  else out.push('- nothing in this codebase (entry point or dead code)')
  if (!focusCallers) {
    if (callees.length) out.push('', `**Depends on (${callees.length})**`, ...callees.slice(0, 10).map((e) => `- ${c.name(e.target)}${e.confidence < 1 ? ' (heuristic link)' : ''}${c.cite(nid, e.line)}`))
    if (data.length) out.push('', '**Data access**', ...data.map((e) => `- **${e.kind}** \`${g.node(e.target).label}\`${c.cite(nid, e.line)}`))
  }
  if (n.flags.length) out.push('', `⚠️ Flags: ${n.flags.join(', ')} (some links are resolved at runtime and cannot be proven statically).`)
  if (['function', 'paragraph', 'class'].includes(n.kind)) {
    const r = impact(g, nid, 4)
    out.push('', `_Change risk: ${r.risk_score}/100 (${r.risk_level}), ${r.upstream.length} dependents. Ask "what breaks if I change ${n.label}?" for the full impact._`)
  }
  return out.join('\n')
}

function tableAnswer(c: Ctx, tid: string, q: string): string {
  const g = c.g
  const wantWrites = /writ|updat|insert|modif/.test(q.toLowerCase())
  const t = g.node(tid)
  const inc = g.inc.get(tid) ?? []
  const writers = inc.filter((e) => e.kind === 'writes')
  const readers = inc.filter((e) => e.kind === 'reads')
  c.hl(tid, ...writers.map((e) => e.source), ...readers.map((e) => e.source))
  const langs = [...new Set(writers.map((e) => g.node(e.source).language))].sort()
  const out = [`### Code that ${wantWrites ? 'writes to' : 'uses'} \`${t.label}\`${c.cite(tid)}`, '']
  if (writers.length) {
    out.push(`\`${t.label}\` is written by **${writers.length} code paths** in **${langs.map(L).join(', ')}**:`, '')
    for (const e of writers) out.push(`- ${c.name(e.source)} (${L(g.node(e.source).language)})${c.cite(e.source, e.line)}`)
  } else out.push(`No code writes to \`${t.label}\`.`)
  if (readers.length) {
    out.push('', `**Read by (${readers.length})**`)
    for (const e of readers) out.push(`- ${c.name(e.source)} (${L(g.node(e.source).language)})${c.cite(e.source, e.line)}`)
  }
  if (langs.length > 1)
    out.push('', `> ⚠️ **Shared mutable state:** ${langs.map(L).join(' and ')} both write \`${t.label}\`. Business rules (e.g. interest formulas) must stay identical in both code bases; a change in one without the other causes silent data drift.`)
  return out.join('\n')
}

function cyclesAnswer(c: Ctx): string {
  const cyc = insights(c.g).cycles
  if (!cyc.length) return '### Circular dependencies\n\nNo circular dependencies were found at class/module level.'
  const out = [`### ${cyc.length} circular dependenc${cyc.length === 1 ? 'y' : 'ies'} found`, '']
  cyc.forEach((cy, i) => {
    c.hl(...cy.nodes)
    out.push(`**${i + 1}. ${[...cy.labels, cy.labels[0]].join(' → ')}** (${cy.languages.join(', ')})`)
    for (const ev of cy.evidence) out.push(`   - ${c.name(ev.source)} ${ev.kind} ${c.name(ev.target)}${c.cite(ev.source, edgeLine(c.g, ev.source, ev.target))}`)
    out.push('')
  })
  out.push('Cycles make components impossible to deploy, test or migrate independently. Break them by extracting the shared logic into a third component or inverting one dependency with an interface/event.')
  return out.join('\n')
}

function deadAnswer(c: Ctx): string {
  const dead = insights(c.g).dead_code
  if (!dead.length) return '### Dead code\n\nEvery function/paragraph has at least one caller or is an entry point.'
  const out = [`### ${dead.length} unreferenced function${dead.length !== 1 ? 's' : ''}`, '']
  for (const d of dead.slice(0, 12)) {
    c.hl(d.id)
    out.push(`- ${c.name(d.id)} (${d.loc} lines)${c.cite(d.id)}`)
  }
  out.push('', '_Entry points (main, controllers, @Bean, tests, first COBOL paragraph) are excluded. Check for reflection or external callers before deleting._')
  return out.join('\n')
}

function batchAnswer(c: Ctx, q: string): string {
  const g = c.g
  const words = (q.match(/[A-Za-z]{4,}/g) ?? []).map((w) => w.toLowerCase()).filter((w) => !STOP.has(w))
  const sources = g.data.sources ?? {}
  const programs = [...g.nodes.values()].filter((n) => n.language === 'cobol' && n.kind === 'file' && !n.tags.includes('copybook'))
  if (!programs.length) return summaryAnswer(c)
  const rank = (p: (typeof programs)[number]) => {
    const text = (sources[p.file ?? ''] ?? p.label).toLowerCase()
    return words.reduce((acc, w) => acc + text.split(w).length - 1, 0) + (words.some((w) => p.label.toLowerCase().includes(w.slice(0, 3))) ? 1 : 0)
  }
  programs.sort((a, b) => rank(b) - rank(a))
  const main = programs[0]
  const mid = main.id
  c.hl(mid)
  const paras = (g.children.get(mid) ?? []).filter((x) => g.node(x).kind === 'paragraph')
  const entry = paras.find((p) => g.node(p).tags.includes('entry')) ?? paras[0]
  const out = [`### Batch flow: \`${main.label.replace(/\.[^.]+$/, '')}\`${c.cite(mid)}`, '']
  const head = sources[main.file ?? ''] ?? ''
  const pm = head.match(/PURPOSE\s*:\s*(.+?)\*\s*$/m)
  if (pm) {
    const parts = [pm[1].trim()]
    const rest = head.slice((pm.index ?? 0) + pm[0].length).split('\n').slice(1, 4)
    for (const line of rest) {
      const m = line.match(/^\s*\*\s{10,}(.+?)\*\s*$/)
      if (!m || m[1].includes(':')) break
      parts.push(m[1].trim())
    }
    out.push(`Purpose (from the program header): _${parts.join(' ').toLowerCase()}_`, '')
  }
  if (entry) {
    out.push(`**Control flow** starting at entry paragraph ${c.name(entry)}:`)
    const seen = new Set<string>()
    const walk = (p: string, depth: number) => {
      let idx = 0
      for (const e of g.out.get(p) ?? []) {
        if (e.kind !== 'performs' || seen.has(e.target)) continue
        const t = e.target
        seen.add(t)
        c.hl(t)
        const extras: string[] = []
        for (const d of g.out.get(t) ?? []) {
          if (d.kind === 'reads' || d.kind === 'writes') extras.push(`${d.kind} \`${g.node(d.target).label}\``)
          else if (d.kind === 'calls') {
            extras.push(`CALLs \`${g.node(d.target).label.replace(/\.[^.]+$/, '')}\``)
            c.hl(d.target)
          }
        }
        idx++
        out.push(`${'   '.repeat(depth)}${depth === 0 ? idx + '.' : '-'} \`${g.node(t).label}\`${extras.length ? ': ' + extras.join(', ') : ''}${c.cite(t)}`)
        if (depth < 2) walk(t, depth + 1)
      }
    }
    walk(entry, 0)
  }
  const touched = (k: string) => [...new Set([mid, ...paras].flatMap((x) => (g.out.get(x) ?? []).filter((e) => e.kind === k).map((e) => g.node(e.target).label)))].sort()
  const reads = touched('reads')
  const writes = touched('writes')
  out.push('', `**Data:** reads ${reads.map((t) => '`' + t + '`').join(', ') || 'nothing'}; writes ${writes.map((t) => '`' + t + '`').join(', ') || 'nothing'}.`)
  const consumers: [string, string, GEdge][] = []
  const coWriters: [string, string, GEdge][] = []
  for (const t of writes) {
    for (const e of g.inc.get(`table:${t}`) ?? []) {
      const src = e.source
      if (src === mid || g.node(src).parent === mid) continue
      if (e.kind === 'reads' && g.node(src).language !== 'java') consumers.push([src, t, e])
      else if (e.kind === 'writes' && g.node(src).language !== 'cobol') coWriters.push([src, t, e])
    }
  }
  if (consumers.length) {
    out.push('', '**Downstream consumers of its output**')
    for (const [src, t, e] of consumers.slice(0, 6)) {
      c.hl(src)
      out.push(`- ${c.name(src)} (${L(g.node(src).language)}) reads \`${t}\`${c.cite(src, e.line)}`)
    }
  }
  if (coWriters.length) {
    out.push('', '**Also written online (shared state)**')
    for (const [src, t, e] of coWriters.slice(0, 6)) {
      c.hl(src)
      out.push(`- ${c.name(src)} (${L(g.node(src).language)}) writes \`${t}\`${c.cite(src, e.line)}`)
    }
    out.push('', '> Keep the online and batch logic in sync: both write the same columns.')
  }
  if (programs.length > 1) out.push('', '**Other batch programs:** ' + programs.slice(1).map((p) => `\`${p.label.replace(/\.[^.]+$/, '')}\`${c.cite(p.id)}`).join(', '))
  return out.join('\n')
}

function summaryAnswer(c: Ctx): string {
  const g = c.g
  const s = g.stats
  const ins = insights(g)
  const langs = Object.entries(s.languages).map(([k, v]) => `${L(k)} (${v} files)`).join(', ')
  const out = [`### ${g.name} at a glance`, '', `**${s.files} files, ${s.loc.toLocaleString()} lines** across ${langs}. The unified graph has ${s.nodes} nodes and ${s.edges} relationships. Health score **${ins.health.score}/100**.`, '', '**Subsystems**']
  for (const sub of g.children.get('sys:root') ?? []) {
    const mods = (g.children.get(sub) ?? []).filter((m) => !g.node(m).tags.includes('tests'))
    out.push(`- **${g.node(sub).label}**: ${mods.map((m) => '`' + g.node(m).label + '`').join(', ')}`)
    c.hl(sub)
  }
  const apis = [...g.nodes.values()].filter((n) => n.kind === 'api')
  const progs = [...g.nodes.values()].filter((n) => n.language === 'cobol' && n.kind === 'file' && !n.tags.includes('copybook'))
  if (apis.length || progs.length) {
    out.push('', '**Entry points**')
    for (const a of apis.slice(0, 6)) out.push(`- \`${a.label}\` → ${c.name(a.parent!)}${c.cite(a.parent!)}`)
    for (const p of progs) out.push(`- Batch program \`${p.label.replace(/\.[^.]+$/, '')}\`${c.cite(p.id)}`)
  }
  if (ins.shared_tables.length) {
    out.push('', '**Core data**')
    for (const t of ins.shared_tables.slice(0, 6)) {
      const warn = t.multi_writer ? ' ⚠️ written from ' + t.writer_languages.map(L).join(' + ') : ''
      out.push(`- \`${t.label}\`: ${t.writers.length} writers, ${t.readers.length} readers${warn}${c.cite(t.id)}`)
    }
  }
  const hot = ins.hotspots.fan_in.slice(0, 3)
  if (hot.length) {
    out.push('', '**Most depended-on code**')
    for (const h of hot) out.push(`- ${c.name(h.id)}: fan-in ${h.fan_in}${c.cite(h.id)}`)
  }
  const warn: string[] = []
  if (ins.cycles.length) warn.push(`${ins.cycles.length} circular dependenc${ins.cycles.length === 1 ? 'y' : 'ies'} (${ins.cycles.slice(0, 2).map((cy) => cy.labels.join(' ↔ ')).join('; ')})`)
  if (ins.dead_code.length) warn.push(`${ins.dead_code.length} unreferenced function(s), e.g. ${c.name(ins.dead_code[0].id)}${c.cite(ins.dead_code[0].id)}`)
  if (ins.unresolved_calls) warn.push(`${ins.unresolved_calls} dynamic call(s) that can only be resolved at runtime`)
  if (warn.length) out.push('', '**Watch out for**', ...warn.map((w) => `- ${w}`))
  out.push('', '**Suggested reading order:** REST controllers → services → repositories → shared tables → batch programs that consume the same tables.')
  return out.join('\n')
}

export function answer(g: CodeGraph, question: string, focus?: string | null): Answer {
  const c = new Ctx(g)
  const entities = extractEntities(g, question, focus)
  const intent = detectIntent(question, entities, g)
  const primary = entities[0]
  let md: string
  if (intent === 'impact' && primary) md = impactAnswer(c, primary)
  else if (intent === 'table') md = tableAnswer(c, entities.find((e) => g.node(e).kind === 'table')!, question)
  else if (intent === 'cycles') md = cyclesAnswer(c)
  else if (intent === 'dead') md = deadAnswer(c)
  else if (intent === 'batch') md = batchAnswer(c, question)
  else if ((intent === 'explain' || intent === 'callers') && primary) {
    md = explainAnswer(c, primary, intent === 'callers')
    for (const extra of entities.slice(1, 3))
      if (['function', 'paragraph', 'table', 'class'].includes(g.node(extra).kind) && extra !== primary) md += '\n\n' + explainAnswer(c, extra)
  } else md = summaryAnswer(c)
  return { intent, entities, answer_markdown: md, citations: [...c.citations.values()], highlighted_nodes: c.highlight.slice(0, 60), source: 'graph (offline)' }
}
