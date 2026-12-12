import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ChevronRight, Crosshair, Download, Droplets, Home, LayoutGrid, Maximize2, Minus, Plus, Code2, Radar, Sparkles,
  Activity, Keyboard, X, Network, GitFork, CircleDot, Search, Compass, ScrollText, Table2, Route, Play, ChevronLeft,
} from 'lucide-react'
import clsx from 'clsx'
import { getAnalysis, getImpact, SAMPLE_ID, type Analysis } from '../lib/analysis'
import { aggregate, drillLevel, levelOf, Representer } from '../lib/engine/views'
import { download, reportMarkdown, toJson, toMermaid } from '../lib/engine/exporter'
import { api, isLive, llmProvider, useBackendStatus } from '../lib/api'
import type { Citation, ImpactResult, Level, View } from '../lib/types'
import { langName } from '../lib/colors'
import { GraphCanvas, type CanvasApi, type LayoutName } from '../components/GraphCanvas'
import { Sidebar, type Filters } from '../components/Sidebar'
import { CodePanel, type CodeTarget } from '../components/CodePanel'
import { ImpactPanel } from '../components/ImpactPanel'
import { CopilotPanel } from '../components/CopilotPanel'
import { InsightsPanel } from '../components/InsightsPanel'
import { CommandPalette } from '../components/CommandPalette'
import { BackendPill } from '../components/BackendPill'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { FullScreenLoader } from '../components/FullScreenLoader'
import { Logo } from '../components/Logo'
import { ThemeToggle } from '../components/ThemeToggle'
import { toggleTheme } from '../lib/theme'
import { gsap, useGSAP, whenMotionOk } from '../lib/motion'
import { useToast } from '../components/Toasts'
import { OverviewPanel, type Scenario } from '../components/OverviewPanel'
import { RulesPanel } from '../components/RulesPanel'
import { DataPanel } from '../components/DataPanel'
import { PlanPanel } from '../components/PlanPanel'

type Tab = 'overview' | 'code' | 'impact' | 'copilot' | 'insights' | 'rules' | 'data' | 'plan'
type Mode = 'normal' | 'impact' | 'dataflow'

const LEVELS: { id: Level; label: string }[] = [
  { id: 'system', label: 'System' },
  { id: 'module', label: 'Module' },
  { id: 'class', label: 'Class' },
  { id: 'function', label: 'Function' },
]

const RAIL: { group: string; items: { id: Tab; label: string; Icon: typeof Code2 }[] }[] = [
  { group: 'Explore', items: [
    { id: 'overview', label: 'Overview', Icon: Compass },
    { id: 'code', label: 'Code', Icon: Code2 },
    { id: 'impact', label: 'Impact', Icon: Radar },
    { id: 'copilot', label: 'Ask', Icon: Sparkles },
  ] },
  { group: 'Modernize', items: [
    { id: 'rules', label: 'Rules', Icon: ScrollText },
    { id: 'data', label: 'Data', Icon: Table2 },
    { id: 'plan', label: 'Plan', Icon: Route },
    { id: 'insights', label: 'Health', Icon: Activity },
  ] },
]

interface TourStep { scenario: string; title: string; body: string }

export default function Workspace() {
  const { id = SAMPLE_ID } = useParams()
  const nav = useNavigate()
  const { toast } = useToast()
  const [analysis, setAnalysis] = useState<Analysis | null>(null)

  useEffect(() => {
    let alive = true
    getAnalysis(id).then(async (a) => {
      if (!alive) return
      if (a) return setAnalysis(a)
      toast('info', 'That analysis has expired', 'Free-tier servers forget uploads after a restart. Opening the UniBank Core sample instead.')
      nav(`/atlas/${SAMPLE_ID}`, { replace: true })
    })
    return () => {
      alive = false
    }
  }, [id, nav, toast])

  if (!analysis) return <FullScreenLoader label="Preparing the atlas" />
  return <WorkspaceInner key={analysis.graph.id} analysis={analysis} />
}

function WorkspaceInner({ analysis }: { analysis: Analysis }) {
  const g = analysis.graph
  const { toast } = useToast()
  const status = useBackendStatus()
  const [level, setLevel] = useState<Level>('module')
  const [focus, setFocus] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [layout, setLayout] = useState<LayoutName>('force')
  const [mode, setMode] = useState<Mode>('normal')
  const [impact, setImpact] = useState<ImpactResult | null>(null)
  const [impactLoading, setImpactLoading] = useState(false)
  const [highlight, setHighlight] = useState<string[]>([])
  const [tab, setTab] = useState<Tab>('overview')
  const [inspectorW, setInspectorW] = useState(() => Math.round(Math.min(560, Math.max(420, window.innerWidth * 0.3))))
  const [tour, setTour] = useState<number | null>(null)
  const [code, setCode] = useState<CodeTarget | null>(null)
  const [palette, setPalette] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  // Opening the workspace: the chrome settles in from its edges while the map fades up
  // underneath. Short (under a second) so it never stands between the user and the map.
  useGSAP(() => {
    const mm = whenMotionOk(() => {
      const q = gsap.utils.selector(root)
      gsap.timeline({ defaults: { duration: 0.55, ease: 'power3.out', clearProps: 'transform,opacity' } })
        .from(q('[data-intro="top"]'), { y: -12, opacity: 0 })
        .from(q('[data-intro="left"]'), { x: -18, opacity: 0 }, 0.08)
        .from(q('[data-intro="right"]'), { x: 18, opacity: 0 }, 0.12)
        .from(q('[data-intro="map"]'), { opacity: 0, scale: 0.985, duration: 0.8, ease: 'power2.out' }, 0.15)
        .from(q('[data-intro="overlay"]'), { y: 8, opacity: 0, stagger: 0.06, duration: 0.45 }, 0.35)
    })
    return () => mm.revert()
  }, { scope: root })
  const [exportOpen, setExportOpen] = useState(false)
  const [help, setHelp] = useState(false)
  const [pendingAsk, setPendingAsk] = useState<string | null>(null)
  const [origin, setOrigin] = useState<{ x: number; y: number } | null>(null)
  const [filters, setFilters] = useState<Filters>(() => ({
    languages: new Set(Object.keys(g.stats.languages)),
    edgeKinds: new Set(['calls', 'imports', 'performs', 'copies', 'reads', 'writes', 'exposes']),
    hideLowConfidence: false,
  }))
  const canvas = useRef<CanvasApi | null>(null)
  const nonce = useRef(0)

  // ------------------------------------------------------------------ view
  const view: View = useMemo(() => {
    const v = aggregate(g, level, focus)
    const langOk = (l: string, kind: string) => kind === 'system' || kind === 'module' && l === 'multi' || filters.languages.has(l) || (kind === 'table' && filters.languages.has('sql'))
    const nodes = v.nodes.filter((n) => n.compound || langOk(n.language, n.kind))
    const ids = new Set(nodes.map((n) => n.id))
    const edges = v.edges.filter((e) => ids.has(e.source) && ids.has(e.target) && filters.edgeKinds.has(e.kind) && (!filters.hideLowConfidence || e.confidence >= 1))
    let keptNodes = nodes
    let keptEdges = edges
    if (mode === 'impact' && impact) {
      // impact view: the blast radius plus one hop of (faded) context
      const R = new Representer(g, level)
      const hit = new Set<string>()
      for (const x of [impact.node, ...impact.upstream.map((u) => u.id), ...impact.downstream.map((d) => d.id)]) {
        const r = R.rep(x)
        if (r) hit.add(r)
      }
      const keep = new Set(hit)
      for (const e of edges) {
        if (hit.has(e.source)) keep.add(e.target)
        if (hit.has(e.target)) keep.add(e.source)
      }
      keptNodes = nodes.filter((n) => n.compound || keep.has(n.id))
      keptEdges = edges.filter((e) => keep.has(e.source) && keep.has(e.target))
    }
    // drop compound parents that lost all their children
    const used = new Set(keptNodes.filter((n) => !n.compound).map((n) => n.display_parent))
    return { ...v, nodes: keptNodes.filter((n) => !n.compound || used.has(n.id)), edges: keptEdges }
  }, [g, level, focus, filters, mode, impact])

  const rep = useMemo(() => new Representer(g, level), [g, level])
  const viewIds = useMemo(() => new Set(view.nodes.map((n) => n.id)), [view])
  const selectedRep = selected ? (viewIds.has(selected) ? selected : rep.rep(selected)) : null

  // ------------------------------------------------------------------ classes
  const { nodeClasses, edgeClasses, emphasis } = useMemo(() => {
    const nc = new Map<string, string[]>()
    const ec = new Map<string, string[]>()
    const add = (m: Map<string, string[]>, k: string | null, c: string) => {
      if (!k) return
      const arr = m.get(k)
      if (arr) {
        if (!arr.includes(c)) arr.push(c)
      } else m.set(k, [c])
    }
    const edgeKeyBetween = (a: string, b: string) => view.edges.filter((e) => (e.source === a && e.target === b) || (e.source === b && e.target === a)).map((e) => `${e.source}|${e.target}|${e.kind}`)
    if (mode === 'impact' && impact) {
      const origin = rep.rep(impact.node) ?? impact.node
      for (const d of impact.downstream) add(nc, rep.rep(d.id), 'down')
      for (const u of impact.upstream) {
        const r = rep.rep(u.id)
        if (r) {
          nc.set(r, (nc.get(r) ?? []).filter((c) => c !== 'down'))
          add(nc, r, 'up')
        }
      }
      add(nc, origin, 'origin')
      for (const e of impact.edges) {
        const a = rep.rep(e.source)
        const b = rep.rep(e.target)
        if (!a || !b || a === b) continue
        for (const k of edgeKeyBetween(a, b)) {
          if (ec.get(k)?.includes('flow-up')) continue
          ec.set(k, ['flow', e.direction === 'up' ? 'flow-up' : 'flow-down'])
        }
      }
      return { nodeClasses: nc, edgeClasses: ec, emphasis: true }
    }
    if (mode === 'dataflow') {
      for (const e of view.edges) {
        if (e.kind === 'reads' || e.kind === 'writes') {
          ec.set(`${e.source}|${e.target}|${e.kind}`, ['flow', e.kind === 'writes' ? 'flow-down' : 'flow-data'])
          add(nc, e.source, 'nbr')
          add(nc, e.target, 'hl')
        }
      }
      return { nodeClasses: nc, edgeClasses: ec, emphasis: true }
    }
    if (highlight.length) {
      const reps = new Set(highlight.map((h) => rep.rep(h)).filter(Boolean) as string[])
      for (const r of reps) add(nc, r, 'hl')
      for (const e of view.edges) if (reps.has(e.source) && reps.has(e.target)) ec.set(`${e.source}|${e.target}|${e.kind}`, ['hl'])
      return { nodeClasses: nc, edgeClasses: ec, emphasis: true }
    }
    return { nodeClasses: nc, edgeClasses: ec, emphasis: false }
  }, [mode, impact, highlight, rep, view])

  // ------------------------------------------------------------------ actions
  const openCode = useCallback((nodeId: string, line?: number | null) => {
    const n = g.nodes.get(nodeId)
    if (!n?.file) return false
    const isContainer = n.kind === 'file' || n.kind === 'module'
    setCode({ file: n.file, start: isContainer ? null : n.line_start, end: isContainer ? null : n.line_end, nodeId, line: line ?? null, nonce: ++nonce.current })
    return true
  }, [g])

  const reveal = useCallback((id: string, opts: { drill?: boolean } = {}) => {
    const n = g.nodes.get(id)
    if (!n) return
    setSelected(id)
    const visibleNow = viewIds.has(id)
    if (!visibleNow && opts.drill !== false && mode !== 'impact') {
      const lvl = n.kind === 'table' ? (level === 'system' ? 'module' : level) : n.kind === 'api' ? 'function' : levelOf(n.kind)
      const parentKinds: Record<Level, string[]> = { system: [], module: ['system'], class: ['module'], function: ['class', 'file'] }
      const container = g.ancestors(id).slice(1).find((a) => parentKinds[lvl].includes(g.node(a).kind) && g.node(a).parent)
      setLevel(lvl)
      setFocus(n.kind === 'table' ? null : container ?? null)
      setOrigin(null)
    }
    setTimeout(() => canvas.current?.center(viewIds.has(id) ? id : rep.rep(id) ?? id), visibleNow ? 0 : 900)
  }, [g, viewIds, mode, level, rep])

  const onTap = useCallback((id: string) => {
    const n = g.nodes.get(id)
    if (!n) return
    setSelected(id)
    if (openCode(id) && (tab === 'overview' || tab === 'code')) setTab('code')
  }, [g, openCode, tab])

  const drill = useCallback((id: string, pos?: { x: number; y: number }) => {
    const n = g.nodes.get(id)
    if (!n) return
    const lvl = drillLevel(n.kind, !n.parent)
    if (!lvl) {
      onTap(id)
      return
    }
    setMode((m) => (m === 'impact' ? 'normal' : m))
    setHighlight([])
    setOrigin(pos ?? null)
    setLevel(lvl)
    setFocus(n.parent ? id : null)
    setSelected(null)
  }, [g, onTap])

  const runImpact = useCallback(async (nodeId?: string | null) => {
    const target = nodeId ?? selected
    if (!target) {
      toast('info', 'Select a node first', 'Click any node on the map, then press I.')
      return
    }
    setTab('impact')
    setImpactLoading(true)
    try {
      const r = await getImpact(analysis, target, 5)
      setImpact(r)
      setMode('impact')
      setHighlight([])
      setFocus(null)
      setOrigin(null)
    } catch {
      toast('error', 'Impact analysis failed')
    } finally {
      setImpactLoading(false)
    }
  }, [selected, analysis, toast])

  const clearAll = useCallback(() => {
    setMode('normal')
    setImpact(null)
    setHighlight([])
    setSelected(null)
  }, [])

  const onCite = useCallback((c: Citation) => {
    const nodeId = c.node_id && g.nodes.has(c.node_id) ? c.node_id : g.nodeAtLine(c.file, c.line) ?? g.fileNode(c.file)
    if (nodeId) {
      const n = g.node(nodeId)
      setCode({ file: c.file, start: n.kind === 'file' ? null : n.line_start, end: n.kind === 'file' ? null : n.line_end, nodeId, line: c.line, nonce: ++nonce.current })
      setSelected(nodeId)
      setTimeout(() => canvas.current?.center(viewIds.has(nodeId) ? nodeId : rep.rep(nodeId) ?? nodeId), 50)
    } else {
      setCode({ file: c.file, line: c.line, nonce: ++nonce.current })
    }
    setTab('code')
  }, [g, viewIds, rep])

  const onLineSelect = useCallback((file: string, line: number) => {
    const nodeId = g.nodeAtLine(file, line)
    if (!nodeId) return
    setSelected(nodeId)
    const r = viewIds.has(nodeId) ? nodeId : rep.rep(nodeId)
    if (r) canvas.current?.center(r)
  }, [g, viewIds, rep])

  const onOpenFile = useCallback((path: string) => {
    const fid = g.fileNode(path)
    setCode({ file: path, nodeId: fid, nonce: ++nonce.current })
    setTab('code')
    if (fid) {
      setSelected(fid)
      const r = viewIds.has(fid) ? fid : rep.rep(fid)
      if (r) canvas.current?.center(r)
    }
  }, [g, viewIds, rep])

  const onHighlight = useCallback((ids: string[], lvl?: 'class') => {
    setMode('normal')
    setImpact(null)
    if (lvl && level !== 'class' && level !== 'function') {
      setLevel('class')
      setFocus(null)
    }
    setHighlight(ids)
    if (ids.length) setTimeout(() => canvas.current?.fit(), 700)
  }, [level])

  const changeLevel = (l: Level) => {
    setOrigin(null)
    setLevel(l)
    setFocus(null)
    if (mode === 'dataflow') return
  }

  const doExport = async (kind: 'png' | 'svg' | 'json' | 'mermaid' | 'md') => {
    setExportOpen(false)
    const slug = g.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'codeatlas'
    try {
      if (kind === 'png' && canvas.current) download(`${slug}-${level}.png`, await canvas.current.png())
      else if (kind === 'svg' && canvas.current) download(`${slug}-${level}.svg`, canvas.current.svg(), 'image/svg+xml')
      else if (kind === 'json') download(`${slug}-graph.json`, toJson(g), 'application/json')
      else if (kind === 'mermaid') download(`${slug}-${level}.mmd`, toMermaid(g, level === 'system' ? 'module' : level))
      else if (kind === 'md') {
        let content = reportMarkdown(g)
        if (analysis.remote && isLive()) {
          try {
            content = (await api.exportReport(g.id, 'markdown')).content
          } catch {
            /* local report is identical in structure */
          }
        }
        download(`${slug}-architecture-report.md`, content, 'text/markdown')
      }
      toast('success', 'Export ready', `Downloaded ${kind.toUpperCase()}`)
    } catch {
      toast('error', 'Export failed')
    }
  }

  // ------------------------------------------------------------------ keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPalette((p) => !p)
        return
      }
      // menus close on Esc wherever focus is, and closing one leaves the selection alone
      if (e.key === 'Escape' && (exportOpen || help)) {
        setExportOpen(false)
        setHelp(false)
        return
      }
      if (typing || palette) return
      if (e.key === 'Escape') {
        clearAll()
        setExportOpen(false)
        setHelp(false)
      } else if (e.key === 'i' || e.key === 'I') runImpact()
      else if (e.key === 'f' || e.key === 'F') canvas.current?.fit()
      else if (e.key === 'd' || e.key === 'D') setMode((m) => (m === 'dataflow' ? 'normal' : 'dataflow'))
      else if (e.key === '?') setHelp((h) => !h)
      else if (e.key === 't' || e.key === 'T') toggleTheme()
      else if (['1', '2', '3', '4'].includes(e.key)) changeLevel((['system', 'module', 'class', 'function'] as Level[])[Number(e.key) - 1])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // ------------------------------------------------------------------ scenarios (video / onboarding)
  const targets = useMemo(() => {
    const nodes = [...g.nodes.values()]
    const fns = nodes.filter((n) => (n.kind === 'function' || n.kind === 'paragraph') && !n.tags.includes('jcl-step'))
    const byFanIn = (a: { metrics: { fan_in: number } }, b: { metrics: { fan_in: number } }) => b.metrics.fan_in - a.metrics.fan_in
    const calc = g.nodes.has('java:com.unibank.service.LoanService#calcInterest') ? 'java:com.unibank.service.LoanService#calcInterest'
      : [...fns].filter((n) => g.out.get(n.id)?.some((e) => e.kind === 'writes')).sort(byFanIn)[0]?.id ?? [...fns].sort(byFanIn)[0]?.id
    const crud = g.data.extras?.crud
    const shared = crud?.per_table.find((t) => t.label === 'LOANS') ?? crud?.per_table.find((t) => t.flags.includes('multi-language writers')) ?? crud?.per_table.find((t) => t.kind === 'table')
    const job = nodes.find((n) => n.tags.includes('jcl-job'))
    const rules = g.data.extras?.rules
    const dup = rules?.duplicates[0]
    const dupRules = dup && rules ? dup.rules.map((id) => rules.rules.find((r) => r.id === id)).filter((r): r is NonNullable<typeof r> => !!r) : []
    return { calc, shared, job, dupRules, plan: g.data.extras?.modernize }
  }, [g])

  const scenarios: Scenario[] = useMemo(() => {
    const out: Scenario[] = [{ id: 'map', title: 'See the whole system on one map', detail: 'Every language and the tables that join them, at module level.' }]
    if (targets.calc) out.push({ id: 'impact', title: `What breaks if ${g.displayName(targets.calc)} changes?`, detail: 'Blast radius across languages, a risk score and the tests to run.' })
    if (targets.job) out.push({ id: 'batch', title: `Follow the nightly job ${targets.job.label}`, detail: 'Job steps, the programs they run and the datasets they pass on.' })
    if (targets.shared) out.push({ id: 'crud', title: `Who writes ${targets.shared.label}?`, detail: 'The create / read / update / delete matrix with the exact statements.' })
    if (targets.dupRules.length) out.push({ id: 'rules', title: 'Find business rules that disagree', detail: 'The same formula in two languages, rounded two different ways.' })
    if (targets.plan?.candidates.length) out.push({ id: 'plan', title: 'Plan the migration', detail: 'Service candidates and the order to move them, with readiness scores.' })
    out.push({ id: 'ask', title: 'Ask a question in plain English', detail: 'Answers come from the graph and cite every file and line.' })
    return out
  }, [g, targets])

  const runScenario = useCallback((id: string) => {
    setHighlight([])
    setMode('normal')
    setImpact(null)
    setOrigin(null)
    if (id === 'map') {
      setLevel('module'); setFocus(null); setSelected(null); setTab('overview')
      setTimeout(() => canvas.current?.fit(), 900)
    } else if (id === 'impact' && targets.calc) {
      setLevel('function'); setFocus(null)
      setSelected(targets.calc)
      openCode(targets.calc)
      void runImpact(targets.calc)
    } else if (id === 'batch' && targets.job) {
      const job = targets.job
      const steps = g.children.get(job.id) ?? []
      const touched = steps.flatMap((s) => (g.out.get(s) ?? []).map((e) => e.target))
      setLevel('class'); setFocus(null)
      setSelected(job.id)
      if (job.file) setCode({ file: job.file, nodeId: job.id, start: null, end: null, nonce: ++nonce.current })
      setTab('code')
      setTimeout(() => setHighlight([job.id, ...steps, ...touched]), 50)
    } else if (id === 'crud' && targets.shared) {
      const t = targets.shared
      setLevel('class'); setFocus(null); setSelected(t.table)
      setTab('data')
      setTimeout(() => setHighlight([t.table, ...t.creators, ...t.updaters, ...t.deleters]), 50)
    } else if (id === 'rules' && targets.dupRules.length) {
      const [a] = targets.dupRules
      setLevel('function'); setFocus(null); setSelected(null)
      setTab('rules')
      setTimeout(() => setHighlight(targets.dupRules.map((r) => r.node_id)), 50)
      const n = g.nodes.get(a.node_id)
      if (a.file) setCode({ file: a.file, start: n?.line_start ?? null, end: n?.line_end ?? null, nodeId: a.node_id, line: a.line, nonce: ++nonce.current })
    } else if (id === 'plan' && targets.plan) {
      const first = targets.plan.candidates.find((c) => c.wave === 1)
      setLevel('class'); setFocus(null); setSelected(null); setTab('plan')
      if (first) setTimeout(() => setHighlight([...first.members.map((m) => m.id), ...first.table_ids]), 50)
    } else if (id === 'ask') {
      setTab('copilot')
      setPendingAsk(targets.plan ? 'What should we migrate first?' : 'Summarize this system for a new developer')
    }
  }, [g, targets, openCode, runImpact])

  const tourSteps: TourStep[] = useMemo(() => {
    const t: TourStep[] = [{ scenario: 'map', title: `${g.name} on one map`, body: `${Object.keys(g.stats.languages).map(langName).join(', ')} in a single graph. Shared tables are the bridges between languages. Double-click any box to open it.` }]
    if (targets.calc) t.push({ scenario: 'impact', title: 'Impact before you change anything', body: `Red is what may break if ${g.displayName(targets.calc)} changes; amber is what it relies on. The chain in the panel crosses from Java into DB2 and the COBOL batch.` })
    if (targets.job) t.push({ scenario: 'batch', title: 'The nightly job, step by step', body: `${targets.job.label} runs Python and COBOL in sequence. Each step links to the program it runs and the datasets it reads and writes.` })
    if (targets.shared) t.push({ scenario: 'crud', title: `Who writes ${targets.shared.label}`, body: `The matrix shows every program that creates, reads, updates or deletes each table.${targets.shared.writer_languages.length > 1 ? ` ${targets.shared.label} is written from ${targets.shared.writer_languages.map(langName).join(' and ')}.` : ''}` })
    if (targets.dupRules.length) t.push({ scenario: 'rules', title: 'Rules hidden in two languages', body: 'The interest formula exists in COBOL and in Java, and they round differently. Rewrites go wrong exactly here.' })
    if (targets.plan) t.push({ scenario: 'plan', title: 'A migration plan you can defend', body: `${targets.plan.summary.candidates} service candidates in ${targets.plan.summary.waves} waves. Wave 1 is what nothing else depends on.` })
    t.push({ scenario: 'ask', title: 'Ask, and get citations', body: 'Every sentence in the answer comes from the graph and links to a file and line. No API key needed.' })
    return t
  }, [g, targets])

  const goTour = (i: number | null) => {
    setTour(i)
    if (i !== null && tourSteps[i]) runScenario(tourSteps[i].scenario)
  }

  // inspector resize
  const startResize = (e: React.MouseEvent) => {
    e.preventDefault()
    const x0 = e.clientX
    const w0 = inspectorW
    const move = (ev: MouseEvent) => setInspectorW(Math.round(Math.min(Math.max(360, w0 + (x0 - ev.clientX)), window.innerWidth * 0.6)))
    const up = () => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
      setTimeout(() => canvas.current?.cy()?.resize(), 0)
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }

  // ------------------------------------------------------------------ breadcrumb
  const crumbBase = selected ?? focus
  const allCrumbs = crumbBase
    ? g.ancestors(crumbBase).slice().reverse().filter((c, i, arr) => {
        const n = g.node(c)
        return !(n.kind === 'file' && arr[i + 1] && g.node(arr[i + 1]).kind === 'class')
      })
    : ['sys:root']
  const crumbs = allCrumbs.length > 4 ? [allCrumbs[0], ...allCrumbs.slice(-3)] : allCrumbs

  const visibleCount = view.nodes.filter((n) => !n.compound).length
  const langs = Object.keys(g.stats.languages)
  const provider = llmProvider()
  const modeLabel = mode === 'impact' ? 'Impact' : mode === 'dataflow' ? 'Data flow' : highlight.length ? 'Highlight' : 'Survey'

  return (
    <div ref={root} className="flex h-screen flex-col overflow-hidden bg-ink-900">
      {/* TOP BAR */}
      <header data-intro="top" className="flex h-12 shrink-0 items-center gap-3 border-b border-rule bg-ink-850 px-3">
        <Link to="/" className="flex items-center rounded px-1 py-1 hover:bg-ink-700" title="Home"><Logo size={24} withText /></Link>
        <div className="h-5 w-px bg-rule" />
        <div className="min-w-0 truncate text-[13.5px] font-medium text-slate-100">{g.name}</div>
        <div className="mx-2 flex items-center rounded-md border border-rule bg-ink-900 p-0.5" role="tablist" aria-label="Zoom level">
          {LEVELS.map((l, i) => (
            <button key={l.id} role="tab" aria-selected={level === l.id} onClick={() => changeLevel(l.id)} title={`${l.label} level (${i + 1})`}
              className={clsx('rounded px-3 py-1 text-[12.5px] font-medium transition-colors', level === l.id ? 'bg-ink-700 text-white shadow-[inset_0_-2px_0_rgb(var(--c-cyan-400))]' : 'text-slate-400 hover:text-slate-200')}>
              {l.label}
            </button>
          ))}
        </div>
        <div className="flex-1" />
        <button onClick={() => setPalette(true)} className="hidden w-60 shrink-0 items-center gap-2 rounded-md border border-rule bg-ink-900 px-2.5 py-1.5 text-[12.5px] text-slate-500 hover:border-slate-600 hover:text-slate-300 xl:flex">
          <Search className="h-3.5 w-3.5" /> <span className="flex-1 truncate whitespace-nowrap text-left">Find a class, table, job…</span><span className="kbd">Ctrl K</span>
        </button>
        <div className="flex items-center gap-1">
          <button className={clsx('btn h-8 px-2.5 text-[12.5px]', mode === 'impact' ? 'bg-breach/15 text-breach-soft ring-1 ring-breach/50' : 'text-slate-300 hover:bg-ink-700')} title="Impact of the selected node (I)"
            onClick={() => (mode === 'impact' ? clearAll() : runImpact())}>
            <Crosshair className="h-3.5 w-3.5" /> Impact
          </button>
          <button className={clsx('btn h-8 px-2.5 text-[12.5px]', mode === 'dataflow' ? 'bg-lang-sql/15 text-lang-sql ring-1 ring-lang-sql/50' : 'text-slate-300 hover:bg-ink-700')} title="Show only reads and writes (D)"
            onClick={() => setMode((m) => (m === 'dataflow' ? 'normal' : 'dataflow'))}>
            <Droplets className="h-3.5 w-3.5" /> Data flow
          </button>
          <div className="relative">
            <button className="btn h-8 px-2.5 text-[12.5px] text-slate-300 hover:bg-ink-700" onClick={() => setExportOpen((o) => !o)} aria-expanded={exportOpen}><Download className="h-3.5 w-3.5" /> Export</button>
            <AnimatePresence>
              {exportOpen && (
                <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} className="glass-strong absolute right-0 top-10 z-40 w-60 rounded-md p-1">
                  {([['png', 'PNG image', 'This view at 2× resolution'], ['svg', 'SVG vector', 'This view, scalable'], ['json', 'JSON graph', 'Every node and edge'], ['mermaid', 'Mermaid diagram', `${level === 'system' ? 'Module' : langName(level)} level, for docs`], ['md', 'Architecture report', 'Markdown with findings']] as const).map(([k, l, d]) => (
                    <button key={k} onClick={() => doExport(k)} className="flex w-full flex-col items-start rounded px-3 py-1.5 text-left hover:bg-ink-700">
                      <span className="text-[13px] text-slate-100">{l}</span>
                      <span className="text-[11.5px] text-slate-500">{d}</span>
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <button className="btn h-8 px-2.5 text-[12.5px] text-slate-300 hover:bg-ink-700" onClick={() => goTour(0)} title="Guided tour"><Play className="h-3.5 w-3.5" /> Tour</button>
          <button className="icon-btn" onClick={() => setHelp(true)} title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts"><Keyboard className="h-4 w-4" /></button>
          <ThemeToggle />
        </div>
        <div className="h-5 w-px bg-rule" />
        <BackendPill />
      </header>

      <div className="flex min-h-0 flex-1">
        {/* LEFT RAIL */}
        <div data-intro="left" className="w-[248px] shrink-0 border-r border-rule bg-ink-850 xl:w-[264px]">
          <ErrorBoundary label="Sidebar">
            <Sidebar graph={g} filters={filters} onFilters={setFilters} activeFile={code?.file ?? null} onOpenFile={onOpenFile} />
          </ErrorBoundary>
        </div>

        {/* MAP */}
        <div className="blueprint relative min-w-0 flex-1">
          <ErrorBoundary label="The map">
            <div data-intro="map" className="absolute inset-0">
            <GraphCanvas
              graph={g}
              view={view}
              layout={layout}
              selected={selectedRep}
              nodeClasses={nodeClasses}
              edgeClasses={edgeClasses}
              emphasis={emphasis}
              origin={origin}
              onTap={onTap}
              onDblTap={drill}
              onBgTap={() => setSelected(null)}
              onReady={(a) => (canvas.current = a)}
            />
            </div>
          </ErrorBoundary>

          {/* breadcrumb */}
          <nav data-intro="overlay" aria-label="Location" className="absolute left-3 top-3 z-10 flex max-w-[calc(100%-200px)] items-center gap-0.5 rounded-md border border-rule bg-ink-850/95 px-1 py-1 text-[12.5px] shadow-panel">
            <button className="icon-btn h-6 w-6" title="Back to the module map" aria-label="Back to the module map" onClick={() => changeLevel('module')}><Home className="h-3.5 w-3.5" /></button>
            {crumbs.map((c, i) => {
              const n = g.node(c)
              return (
                <span key={c} className="flex min-w-0 items-center">
                  {i > 0 && <ChevronRight className="h-3 w-3 shrink-0 text-slate-600" />}
                  <button
                    onClick={() => (i === crumbs.length - 1 && selected === c ? onTap(c) : drill(c))}
                    className={clsx('max-w-[170px] truncate rounded px-1.5 py-0.5 hover:bg-ink-700', i === crumbs.length - 1 ? 'text-white' : 'text-slate-400')}
                  >
                    {i === 0 ? g.name : i === 1 && allCrumbs.length > 4 ? `… ${n.label}` : n.kind === 'file' && n.language === 'cobol' ? n.label.replace(/\.[^.]+$/, '') : n.label}
                  </button>
                </span>
              )
            })}
          </nav>

          {/* layout + zoom */}
          <div className="absolute right-3 top-3 z-10 flex items-center gap-0.5 rounded-md border border-rule bg-ink-850/95 p-0.5 shadow-panel">
            <LayoutSwitch value={layout} onChange={setLayout} />
            <div className="mx-0.5 h-5 w-px bg-rule" />
            <button className="icon-btn h-7 w-7" title="Zoom in" aria-label="Zoom in" onClick={() => canvas.current?.zoom(1.3)}><Plus className="h-4 w-4" /></button>
            <button className="icon-btn h-7 w-7" title="Zoom out" aria-label="Zoom out" onClick={() => canvas.current?.zoom(1 / 1.3)}><Minus className="h-4 w-4" /></button>
            <button className="icon-btn h-7 w-7" title="Fit to screen (F)" aria-label="Fit to screen" onClick={() => canvas.current?.fit()}><Maximize2 className="h-4 w-4" /></button>
          </div>

          {/* mode banner */}
          <AnimatePresence>
            {(mode !== 'normal' || highlight.length > 0) && (
              <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="absolute left-3 top-14 z-10 flex max-w-[calc(100%-24px)] items-center gap-3 rounded-md border border-rule bg-ink-850/95 px-3 py-1.5 text-[12.5px] shadow-panel">
                {mode === 'impact' && impact && (
                  <>
                    <span className="flex items-center gap-1.5 text-slate-100"><span className="h-2 w-2 rounded-full bg-cyan-400" />{impact.label}</span>
                    <span className="flex items-center gap-1.5 text-breach-soft"><span className="h-2 w-2 rounded-full bg-breach" />{impact.upstream.length} may break</span>
                    <span className="flex items-center gap-1.5 text-signal-soft"><span className="h-2 w-2 rounded-full bg-signal" />{impact.downstream.length} relied on</span>
                    <span className="font-semibold text-white">Risk {impact.risk_score}</span>
                  </>
                )}
                {mode === 'dataflow' && <span className="text-slate-200"><span className="text-lang-sql">Green</span> reads, <span className="text-signal">amber</span> writes, between code and data</span>}
                {mode === 'normal' && highlight.length > 0 && <span className="text-violet-200">{highlight.length} nodes highlighted</span>}
                <button className="flex items-center gap-1 text-slate-400 hover:text-white" onClick={clearAll}><X className="h-3 w-3" /> Clear <span className="kbd">Esc</span></button>
              </motion.div>
            )}
          </AnimatePresence>

          {visibleCount === 0 && (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="sheet rounded-md p-6 text-center">
                <div className="text-sm text-slate-200">The filters hide every node.</div>
                <button className="btn-outline mt-3 text-xs" onClick={() => setFilters({ languages: new Set(langs), edgeKinds: new Set(['calls', 'imports', 'performs', 'copies', 'reads', 'writes', 'exposes']), hideLowConfidence: false })}>Reset filters</button>
              </div>
            </div>
          )}

          {/* TITLE BLOCK: an engineering-drawing title block in place of a status bar */}
          <div data-intro="overlay" className="absolute bottom-3 left-3 z-10 grid grid-cols-[minmax(0,1fr)_auto] overflow-hidden rounded-md border border-rule bg-ink-850/95 text-[12px] shadow-panel" aria-label="Map details">
            <div className="border-b border-r border-rule px-3 py-1.5">
              <div className="font-display text-[14px] font-semibold leading-tight text-slate-100">{g.name}</div>
              <div className="text-[11.5px] text-slate-400">{g.stats.files} files, {g.stats.loc.toLocaleString()} lines</div>
            </div>
            <div className="border-b border-rule px-3 py-1.5">
              <div className="text-[11px] text-slate-500">Scale</div>
              <div className="font-medium text-slate-100">{langName(level)}</div>
            </div>
            <div className="col-span-2 grid grid-cols-3 divide-x divide-rule">
              <TitleCell label="Nodes" value={`${visibleCount} of ${g.stats.nodes}`} />
              <TitleCell label="Edges" value={`${view.edges.length} of ${g.stats.edges}`} />
              <TitleCell label="Mode" value={modeLabel} />
            </div>
          </div>

          {/* guided tour */}
          <AnimatePresence>
            {tour !== null && tourSteps[tour] && (
              <motion.div key="tour" initial={{ opacity: 0, y: 10, x: '-50%' }} animate={{ opacity: 1, y: 0, x: '-50%' }} exit={{ opacity: 0, y: 10, x: '-50%' }}
                className="absolute bottom-[92px] left-1/2 z-20 w-[min(500px,calc(100%-32px))] border border-cyan-400/60 bg-ink-800 shadow-float" role="dialog" aria-label="Guided tour">
                <div className="flex items-center gap-3 border-b border-rule px-4 py-2">
                  <span className="text-[12px] text-slate-400">Step {tour + 1} of {tourSteps.length}</span>
                  <div className="flex flex-1 gap-1">{tourSteps.map((_, i) => <span key={i} className={clsx('h-1 flex-1 rounded-full', i <= tour ? 'bg-cyan-400' : 'bg-ink-600')} />)}</div>
                  <button className="icon-btn h-6 w-6" onClick={() => setTour(null)} aria-label="End tour"><X className="h-3.5 w-3.5" /></button>
                </div>
                <div className="px-4 py-3">
                  <div className="font-display text-[17px] font-semibold text-white">{tourSteps[tour].title}</div>
                  <p className="mt-1 text-[13.5px] leading-relaxed text-slate-300">{tourSteps[tour].body}</p>
                  <div className="mt-3 flex items-center justify-between">
                    <button className="btn-ghost h-8 px-2 text-[13px]" disabled={tour === 0} onClick={() => goTour(tour - 1)}><ChevronLeft className="h-4 w-4" /> Back</button>
                    {tour < tourSteps.length - 1
                      ? <button className="btn-primary h-8 px-3 text-[13px]" onClick={() => goTour(tour + 1)}>Next <ChevronRight className="h-4 w-4" /></button>
                      : <button className="btn-primary h-8 px-3 text-[13px]" onClick={() => setTour(null)}>Finish</button>}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* INSPECTOR */}
        <div data-intro="right" className="relative flex shrink-0 border-l border-rule bg-ink-900" style={{ width: inspectorW }}>
          <div className="absolute -left-1 top-0 z-20 h-full w-2 cursor-col-resize hover:bg-cyan-400/30" onMouseDown={startResize} role="separator" aria-orientation="vertical" aria-label="Resize panel" />
          <div className="relative min-w-0 flex-1">
            <div className={clsx('absolute inset-0', tab !== 'overview' && 'hidden')}>
              <ErrorBoundary label="Overview">
                <OverviewPanel analysis={analysis} scenarios={scenarios} onScenario={runScenario} onTour={() => goTour(0)} onHighlight={onHighlight} onTab={setTab} />
              </ErrorBoundary>
            </div>
            <div className={clsx('absolute inset-0', tab !== 'code' && 'hidden')}>
              <ErrorBoundary label="Code viewer"><CodePanel analysis={analysis} target={code} onLineSelect={onLineSelect} /></ErrorBoundary>
            </div>
            <div className={clsx('absolute inset-0', tab !== 'impact' && 'hidden')}>
              <ErrorBoundary label="Impact panel">
                <ImpactPanel graph={g} selected={selected} result={impact} loading={impactLoading} onAnalyze={() => runImpact()} onClear={clearAll}
                  onPick={(id) => { reveal(id, { drill: false }); openCode(id) }} onAsk={(q) => { setPendingAsk(q); setTab('copilot') }} />
              </ErrorBoundary>
            </div>
            <div className={clsx('absolute inset-0', tab !== 'copilot' && 'hidden')}>
              <ErrorBoundary label="Copilot">
                <CopilotPanel analysis={analysis} focusNode={selected} pending={pendingAsk} onPendingConsumed={() => setPendingAsk(null)} onCite={onCite} onHighlight={onHighlight} />
              </ErrorBoundary>
            </div>
            <div className={clsx('absolute inset-0', tab !== 'rules' && 'hidden')}>
              <ErrorBoundary label="Rules">{tab === 'rules' && <RulesPanel analysis={analysis} onCite={onCite} onHighlight={onHighlight} />}</ErrorBoundary>
            </div>
            <div className={clsx('absolute inset-0', tab !== 'data' && 'hidden')}>
              <ErrorBoundary label="Data">{tab === 'data' && <DataPanel analysis={analysis} onCite={onCite} onHighlight={onHighlight} />}</ErrorBoundary>
            </div>
            <div className={clsx('absolute inset-0', tab !== 'plan' && 'hidden')}>
              <ErrorBoundary label="Plan">{tab === 'plan' && <PlanPanel analysis={analysis} onCite={onCite} onHighlight={onHighlight} />}</ErrorBoundary>
            </div>
            <div className={clsx('absolute inset-0', tab !== 'insights' && 'hidden')}>
              <ErrorBoundary label="Health">
                {tab === 'insights' || impact ? <InsightsPanel analysis={analysis} onHighlight={onHighlight} onPick={(id) => { reveal(id); openCode(id) }} /> : null}
              </ErrorBoundary>
            </div>
          </div>
          {/* activity rail */}
          <nav className="flex w-[60px] shrink-0 flex-col border-l border-rule bg-ink-850 py-1.5" aria-label="Panels">
            {RAIL.map((grp, gi) => (
              <div key={grp.group} className={clsx(gi > 0 && 'mt-1.5 border-t border-rule pt-1.5')}>
                <div className="pb-1 text-center text-[10px] text-slate-500">{grp.group}</div>
                {grp.items.map(({ id, label, Icon }) => (
                  <button key={id} onClick={() => setTab(id)} aria-current={tab === id ? 'page' : undefined}
                    className={clsx('relative mx-1 flex w-[52px] flex-col items-center gap-0.5 rounded py-1.5 text-[11px] transition-colors', tab === id ? 'bg-ink-700 text-white' : 'text-slate-400 hover:bg-ink-700/60 hover:text-slate-200')}>
                    {tab === id && <span className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-full bg-cyan-400" />}
                    <Icon className="h-4 w-4" />
                    {label}
                    {id === 'impact' && impact && <span className="absolute right-2 top-1.5 h-1.5 w-1.5 rounded-full bg-breach" />}
                  </button>
                ))}
              </div>
            ))}
            <div className="flex-1" />
            <div className="px-1 text-center text-[10px] leading-tight text-slate-500" title="Where copilot answers come from">
              {status === 'live' && provider !== 'none' ? provider : 'Graph AI'}
            </div>
          </nav>
        </div>
      </div>

      <CommandPalette open={palette} graph={g} onClose={() => setPalette(false)} onPick={(id) => { reveal(id); openCode(id); setTab('code') }} />
      <AnimatePresence>
        {help && (
          <motion.div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/70" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setHelp(false)}>
            <motion.div initial={{ scale: 0.98 }} animate={{ scale: 1 }} className="glass-strong w-[400px] rounded-md p-5" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Keyboard shortcuts">
              <div className="mb-3 flex items-center justify-between"><div className="panel-title">Keyboard shortcuts</div><button className="icon-btn h-7 w-7" onClick={() => setHelp(false)} aria-label="Close"><X className="h-4 w-4" /></button></div>
              {[['Ctrl K', 'Find anything'], ['I', 'Impact of the selected node'], ['D', 'Data-flow mode'], ['F', 'Fit the map to the screen'], ['1 to 4', 'System, module, class, function level'], ['Esc', 'Clear impact, highlights and selection'], ['T', 'Light or dark theme'], ['Double-click', 'Open a node'], ['?', 'This list']].map(([k, d]) => (
                <div key={k} className="flex items-center justify-between border-t border-rule/50 py-1.5 text-[13px]"><span className="text-slate-300">{d}</span><span className="kbd">{k}</span></div>
              ))}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function TitleCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-3 py-1.5">
      <div className="text-[11px] text-slate-500">{label}</div>
      <div className="tabular font-medium text-slate-100">{value}</div>
    </div>
  )
}

function LayoutSwitch({ value, onChange }: { value: LayoutName; onChange: (l: LayoutName) => void }) {
  const opts: { id: LayoutName; label: string; Icon: typeof LayoutGrid }[] = [
    { id: 'force', label: 'Grouped', Icon: Network },
    { id: 'hierarchical', label: 'Layered', Icon: GitFork },
    { id: 'concentric', label: 'Rings', Icon: CircleDot },
  ]
  return (
    <div className="flex items-center gap-0.5" role="radiogroup" aria-label="Layout">
      {opts.map(({ id, label, Icon }) => (
        <button key={id} role="radio" aria-checked={value === id} title={`${label} layout`} aria-label={`${label} layout`} onClick={() => onChange(id)} className={clsx('icon-btn h-7 w-7', value === id && 'bg-ink-700 text-cyan-300')}>
          <Icon className="h-4 w-4" />
        </button>
      ))}
    </div>
  )
}
