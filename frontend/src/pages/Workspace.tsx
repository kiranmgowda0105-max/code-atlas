import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ChevronRight, Crosshair, Download, Droplets, Home, LayoutGrid, Maximize2, Minus, Plus, Code2, Radar, Sparkles,
  BarChart3, Keyboard, X, Network, GitFork, CircleDot, Search,
} from 'lucide-react'
import clsx from 'clsx'
import { getAnalysis, getImpact, SAMPLE_ID, type Analysis } from '../lib/analysis'
import { aggregate, drillLevel, levelOf, Representer } from '../lib/engine/views'
import { download, reportMarkdown, toJson, toMermaid } from '../lib/engine/exporter'
import { api, isLive, llmProvider, useBackendStatus } from '../lib/api'
import type { Citation, ImpactResult, Level, View } from '../lib/types'
import { LANG_COLORS, langName } from '../lib/colors'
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
import { useToast } from '../components/Toasts'

type Tab = 'code' | 'impact' | 'copilot' | 'insights'
type Mode = 'normal' | 'impact' | 'dataflow'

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
  const [tab, setTab] = useState<Tab>('code')
  const [code, setCode] = useState<CodeTarget | null>(null)
  const [palette, setPalette] = useState(false)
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
    if (openCode(id)) {
      if (tab !== 'impact' && tab !== 'copilot') setTab('code')
    }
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
      if (typing || palette) return
      if (e.key === 'Escape') {
        clearAll()
        setExportOpen(false)
        setHelp(false)
      } else if (e.key === 'i' || e.key === 'I') runImpact()
      else if (e.key === 'f' || e.key === 'F') canvas.current?.fit()
      else if (e.key === 'd' || e.key === 'D') setMode((m) => (m === 'dataflow' ? 'normal' : 'dataflow'))
      else if (e.key === '?') setHelp((h) => !h)
      else if (['1', '2', '3', '4'].includes(e.key)) changeLevel((['system', 'module', 'class', 'function'] as Level[])[Number(e.key) - 1])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // ------------------------------------------------------------------ breadcrumb
  const crumbBase = selected ?? focus
  const allCrumbs = crumbBase
    ? g.ancestors(crumbBase).slice().reverse().filter((c, i, arr) => {
        const n = g.node(c)
        // a Java file node is redundant next to its class
        return !(n.kind === 'file' && arr[i + 1] && g.node(arr[i + 1]).kind === 'class')
      })
    : ['sys:root']
  const crumbs = allCrumbs.length > 4 ? [allCrumbs[0], ...allCrumbs.slice(-3)] : allCrumbs

  const visibleCount = view.nodes.filter((n) => !n.compound).length
  const langs = Object.keys(g.stats.languages)
  const provider = llmProvider()

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-ink-950">
      {/* HEADER */}
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-white/[0.06] bg-ink-900/60 px-3 backdrop-blur-xl">
        <Link to="/" className="flex items-center gap-2 rounded-md px-1 py-1 hover:bg-white/[0.04]" title="Home"><Logo size={24} withText /></Link>
        <div className="h-5 w-px bg-white/10" />
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-medium text-white">{g.name}</span>
          <div className="hidden items-center gap-1 lg:flex">
            {langs.map((l) => <span key={l} className="chip py-0 text-[10px]"><span className="h-1.5 w-1.5 rounded-full" style={{ background: LANG_COLORS[l] }} />{langName(l)}</span>)}
          </div>
        </div>
        <div className="flex-1" />
        <button onClick={() => setPalette(true)} className="hidden items-center gap-2 rounded-lg border border-white/10 bg-ink-950/60 px-2.5 py-1.5 text-xs text-slate-500 hover:text-slate-300 md:flex">
          <Search className="h-3.5 w-3.5" /> Search <span className="kbd">Ctrl K</span>
        </button>
        <button className="icon-btn" onClick={() => setHelp(true)} title="Keyboard shortcuts (?)"><Keyboard className="h-4 w-4" /></button>
        <BackendPill />
      </header>

      <div className="flex min-h-0 flex-1">
        {/* LEFT */}
        <div className="w-[264px] shrink-0 border-r border-white/[0.06] bg-ink-900/40 xl:w-[280px]">
          <ErrorBoundary label="Sidebar">
            <Sidebar graph={g} level={level} onLevel={changeLevel} filters={filters} onFilters={setFilters} activeFile={code?.file ?? null} onOpenFile={onOpenFile} onSearch={() => setPalette(true)} />
          </ErrorBoundary>
        </div>

        {/* CENTER */}
        <div className="relative min-w-0 flex-1 bg-[radial-gradient(ellipse_at_center,rgba(13,20,40,0.9),#04060d_75%)]">
          <div className="pointer-events-none absolute inset-0 opacity-[0.35] [background-image:radial-gradient(rgba(148,163,184,0.12)_1px,transparent_1px)] [background-size:22px_22px]" />
          <ErrorBoundary label="The map">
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
          </ErrorBoundary>

          {/* breadcrumb */}
          <div className="absolute left-3 top-3 z-10 flex max-w-[calc(100%-400px)] items-center gap-0.5 rounded-lg border border-white/10 bg-ink-900/80 px-1.5 py-1 text-[12px] shadow-panel backdrop-blur">
            <button className="icon-btn h-6 w-6" title="Back to overview" onClick={() => changeLevel('module')}><Home className="h-3.5 w-3.5" /></button>
            {crumbs.map((c, i) => {
              const n = g.node(c)
              return (
                <span key={c} className="flex min-w-0 items-center">
                  {i > 0 && <ChevronRight className="h-3 w-3 shrink-0 text-slate-600" />}
                  <button
                    onClick={() => (i === crumbs.length - 1 && selected === c ? onTap(c) : drill(c))}
                    className={clsx('max-w-[150px] truncate rounded px-1.5 py-0.5 hover:bg-white/[0.06]', i === crumbs.length - 1 ? 'text-white' : 'text-slate-400')}
                  >
                    {i === 0 ? g.name : i === 1 && allCrumbs.length > 4 ? `… ${n.label}` : n.kind === 'file' && n.language === 'cobol' ? n.label.replace(/\.[^.]+$/, '') : n.label}
                  </button>
                </span>
              )
            })}
          </div>

          {/* toolbar */}
          <div className="absolute right-3 top-3 z-10 flex items-center gap-1 rounded-lg border border-white/10 bg-ink-900/80 p-1 shadow-panel backdrop-blur">
            <LayoutSwitch value={layout} onChange={setLayout} />
            <div className="mx-0.5 h-5 w-px bg-white/10" />
            <button className={clsx('btn h-8 px-2.5 text-xs', mode === 'impact' ? 'bg-rose-500/20 text-rose-200 ring-1 ring-rose-400/40' : 'text-slate-300 hover:bg-white/[0.06]')} title="Impact mode (I)"
              onClick={() => (mode === 'impact' ? clearAll() : runImpact())}>
              <Crosshair className="h-3.5 w-3.5" /> Impact
            </button>
            <button className={clsx('btn h-8 px-2.5 text-xs', mode === 'dataflow' ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/40' : 'text-slate-300 hover:bg-white/[0.06]')} title="Data-flow mode (D)"
              onClick={() => setMode((m) => (m === 'dataflow' ? 'normal' : 'dataflow'))}>
              <Droplets className="h-3.5 w-3.5" /> Data flow
            </button>
            <div className="relative">
              <button className="btn h-8 px-2.5 text-xs text-slate-300 hover:bg-white/[0.06]" onClick={() => setExportOpen((o) => !o)}><Download className="h-3.5 w-3.5" /> Export</button>
              <AnimatePresence>
                {exportOpen && (
                  <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} className="glass-strong absolute right-0 top-10 w-56 rounded-xl p-1">
                    {([['png', 'PNG image', 'current view, 2× resolution'], ['svg', 'SVG vector', 'current view'], ['json', 'JSON graph', 'full graph, all nodes & edges'], ['mermaid', 'Mermaid diagram', `${level === 'system' ? 'module' : level} level`], ['md', 'Architecture report', 'Markdown with findings']] as const).map(([k, l, d]) => (
                      <button key={k} onClick={() => doExport(k)} className="flex w-full flex-col items-start rounded-lg px-3 py-1.5 text-left hover:bg-white/[0.05]">
                        <span className="text-[12.5px] text-slate-100">{l}</span>
                        <span className="text-[10.5px] text-slate-500">{d}</span>
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* zoom controls */}
          <div className="absolute bottom-[136px] right-3 z-10 flex flex-col gap-0.5 rounded-lg border border-white/10 bg-ink-900/80 p-1 shadow-panel backdrop-blur">
            <button className="icon-btn" title="Zoom in" onClick={() => canvas.current?.zoom(1.3)}><Plus className="h-4 w-4" /></button>
            <button className="icon-btn" title="Zoom out" onClick={() => canvas.current?.zoom(1 / 1.3)}><Minus className="h-4 w-4" /></button>
            <button className="icon-btn" title="Fit (F)" onClick={() => canvas.current?.fit()}><Maximize2 className="h-4 w-4" /></button>
          </div>

          {/* mode banner */}
          <AnimatePresence>
            {(mode !== 'normal' || highlight.length > 0) && (
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} className="absolute left-3 top-14 z-10 flex max-w-[calc(100%-24px)] items-center gap-3 rounded-full border border-white/10 bg-ink-900/90 px-4 py-1.5 text-[12px] shadow-panel backdrop-blur">
                {mode === 'impact' && impact && (
                  <>
                    <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-cyan-400" />{impact.label}</span>
                    <span className="flex items-center gap-1.5 text-rose-300"><span className="h-2 w-2 rounded-full bg-rose-500" />{impact.upstream.length} upstream</span>
                    <span className="flex items-center gap-1.5 text-amber-300"><span className="h-2 w-2 rounded-full bg-amber-500" />{impact.downstream.length} downstream</span>
                    <span className="font-semibold text-white">risk {impact.risk_score}</span>
                  </>
                )}
                {mode === 'dataflow' && <span className="text-emerald-200">Data-flow mode: reads (green) and writes (amber) between code and tables</span>}
                {mode === 'normal' && highlight.length > 0 && <span className="text-violet-200">Highlighting {highlight.length} nodes</span>}
                <button className="flex items-center gap-1 text-slate-400 hover:text-white" onClick={clearAll}><X className="h-3 w-3" /> clear <span className="kbd">Esc</span></button>
              </motion.div>
            )}
          </AnimatePresence>

          {visibleCount === 0 && (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="glass rounded-xl p-6 text-center">
                <div className="text-sm text-slate-200">Nothing to show with the current filters.</div>
                <button className="btn-outline mt-3 text-xs" onClick={() => setFilters({ languages: new Set(langs), edgeKinds: new Set(['calls', 'imports', 'performs', 'copies', 'reads', 'writes', 'exposes']), hideLowConfidence: false })}>Reset filters</button>
              </div>
            </div>
          )}
          <div className="pointer-events-none absolute bottom-3 left-3 z-10 text-[11px] text-slate-500">
            <span className="rounded-md bg-ink-900/70 px-2 py-1">{level} level · double-click to drill down · <span className="kbd">?</span> shortcuts</span>
          </div>
        </div>

        {/* RIGHT */}
        <div className="flex w-[400px] shrink-0 flex-col border-l border-white/[0.06] bg-ink-900/40 xl:w-[450px]">
          <div className="flex shrink-0 items-center gap-0.5 border-b border-white/[0.06] p-1.5">
            {([['code', 'Code', Code2], ['impact', 'Impact', Radar], ['copilot', 'Copilot', Sparkles], ['insights', 'Insights', BarChart3]] as const).map(([k, l, Icon]) => (
              <button key={k} onClick={() => setTab(k)} className={clsx('relative flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-[12.5px] font-medium transition', tab === k ? 'text-white' : 'text-slate-400 hover:text-slate-200')}>
                {tab === k && <motion.div layoutId="tab-bg" className="absolute inset-0 rounded-md bg-white/[0.07] ring-1 ring-white/10" transition={{ type: 'spring', damping: 30, stiffness: 400 }} />}
                <Icon className="relative h-3.5 w-3.5" /><span className="relative">{l}</span>
                {k === 'impact' && impact && <span className="relative h-1.5 w-1.5 rounded-full bg-rose-400" />}
              </button>
            ))}
          </div>
          <div className="relative min-h-0 flex-1">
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
            <div className={clsx('absolute inset-0', tab !== 'insights' && 'hidden')}>
              <ErrorBoundary label="Insights">
                {tab === 'insights' || impact ? <InsightsPanel analysis={analysis} onHighlight={onHighlight} onPick={(id) => { reveal(id); openCode(id) }} /> : null}
              </ErrorBoundary>
            </div>
          </div>
        </div>
      </div>

      {/* STATUS BAR */}
      <footer className="flex h-7 shrink-0 items-center gap-4 border-t border-white/[0.06] bg-ink-900/70 px-3 text-[11px] text-slate-500">
        <span className="flex items-center gap-1.5"><CircleDot className="h-3 w-3" />{visibleCount} / {g.stats.nodes} nodes</span>
        <span className="flex items-center gap-1.5"><GitFork className="h-3 w-3" />{view.edges.length} / {g.stats.edges} edges</span>
        <span className="hidden items-center gap-2 md:flex">
          {Object.entries(g.stats.languages).map(([l, n]) => <span key={l} className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full" style={{ background: LANG_COLORS[l] }} />{langName(l)} {n}</span>)}
        </span>
        <span className="hidden lg:inline">{g.stats.loc.toLocaleString()} LOC</span>
        <span className="hidden lg:inline">analyzed in {g.stats.analysis_ms} ms</span>
        <div className="flex-1" />
        <span className="flex items-center gap-1"><Network className="h-3 w-3" />{layout} layout</span>
        <span>AI: {status === 'live' && provider !== 'none' ? provider : 'graph-grounded engine'}</span>
        <BackendPill />
      </footer>

      <CommandPalette open={palette} graph={g} onClose={() => setPalette(false)} onPick={(id) => { reveal(id); openCode(id); setTab('code') }} />
      <AnimatePresence>
        {help && (
          <motion.div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/60 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setHelp(false)}>
            <motion.div initial={{ scale: 0.97 }} animate={{ scale: 1 }} className="glass-strong w-[380px] rounded-2xl p-5" onClick={(e) => e.stopPropagation()}>
              <div className="mb-3 flex items-center justify-between"><div className="font-medium text-white">Keyboard shortcuts</div><button className="icon-btn h-7 w-7" onClick={() => setHelp(false)}><X className="h-4 w-4" /></button></div>
              {[['Ctrl K', 'Search / command palette'], ['I', 'Impact analysis on selected node'], ['D', 'Toggle data-flow mode'], ['F', 'Fit graph to screen'], ['1 to 4', 'System / Module / Class / Function level'], ['Esc', 'Clear impact, highlights & selection'], ['Double-click', 'Drill into a node'], ['?', 'This help']].map(([k, d]) => (
                <div key={k} className="flex items-center justify-between py-1.5 text-sm"><span className="text-slate-400">{d}</span><span className="kbd">{k}</span></div>
              ))}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function LayoutSwitch({ value, onChange }: { value: LayoutName; onChange: (l: LayoutName) => void }) {
  const opts: { id: LayoutName; label: string; Icon: typeof LayoutGrid }[] = [
    { id: 'force', label: 'Force', Icon: Network },
    { id: 'hierarchical', label: 'Hierarchical', Icon: GitFork },
    { id: 'concentric', label: 'Concentric', Icon: CircleDot },
  ]
  return (
    <div className="flex items-center gap-0.5">
      {opts.map(({ id, label, Icon }) => (
        <button key={id} title={`${label} layout`} onClick={() => onChange(id)} className={clsx('icon-btn', value === id && 'bg-white/[0.08] text-cyan-300')}>
          <Icon className="h-4 w-4" />
        </button>
      ))}
    </div>
  )
}
