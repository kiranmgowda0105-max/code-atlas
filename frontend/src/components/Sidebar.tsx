import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Folder, FolderOpen, Search, SlidersHorizontal, Map as MapIcon, Shapes } from 'lucide-react'
import clsx from 'clsx'
import type { CodeGraph } from '../lib/engine/graph'
import type { Level } from '../lib/types'
import { EDGE_COLORS, EDGE_LABELS, LANG_COLORS, langName } from '../lib/colors'
import { LangBadge } from './LangIcon'

export interface Filters {
  languages: Set<string>
  edgeKinds: Set<string>
  hideLowConfidence: boolean
}

interface TreeNode {
  name: string
  path: string
  children: Map<string, TreeNode>
  file?: string
}

function buildTree(files: string[]): TreeNode {
  const root: TreeNode = { name: '', path: '', children: new Map() }
  for (const f of files) {
    const parts = f.split('/')
    let cur = root
    parts.forEach((p, i) => {
      const path = parts.slice(0, i + 1).join('/')
      if (!cur.children.has(p)) cur.children.set(p, { name: p, path, children: new Map(), file: i === parts.length - 1 ? f : undefined })
      cur = cur.children.get(p)!
    })
  }
  // collapse single-child directory chains (src/main/java/com/unibank → one row)
  const collapse = (n: TreeNode): TreeNode => {
    for (const [k, c] of n.children) n.children.set(k, collapse(c))
    if (!n.file && n.children.size === 1 && n.name) {
      const only = [...n.children.values()][0]
      if (!only.file) return { ...only, name: `${n.name}/${only.name}` }
    }
    return n
  }
  return collapse(root)
}

const LEVELS: { id: Level; label: string }[] = [
  { id: 'system', label: 'System' },
  { id: 'module', label: 'Module' },
  { id: 'class', label: 'Class' },
  { id: 'function', label: 'Function' },
]

export function Sidebar({
  graph, level, onLevel, filters, onFilters, activeFile, onOpenFile, onSearch,
}: {
  graph: CodeGraph
  level: Level
  onLevel: (l: Level) => void
  filters: Filters
  onFilters: (f: Filters) => void
  activeFile: string | null
  onOpenFile: (path: string) => void
  onSearch: () => void
}) {
  const tree = useMemo(() => buildTree(graph.data.files), [graph])
  const fileLang = useMemo(() => {
    const m = new Map<string, string>()
    for (const n of graph.nodes.values()) if (n.kind === 'file' && n.file) m.set(n.file, n.language)
    return m
  }, [graph])
  const langs = Object.entries(graph.stats.languages)
  const edgeKinds = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of graph.edges) if (e.kind !== 'contains') m.set(e.kind, (m.get(e.kind) ?? 0) + 1)
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }, [graph])
  const [open, setOpen] = useState({ tree: true, filters: true, legend: true })

  const toggleSet = (s: Set<string>, v: string) => {
    const n = new Set(s)
    if (n.has(v)) n.delete(v)
    else n.add(v)
    return n
  }

  return (
    <aside className="flex h-full w-full flex-col overflow-hidden">
      <div className="space-y-3 border-b border-white/[0.06] p-3">
        <button onClick={onSearch} className="flex w-full items-center gap-2 rounded-lg border border-white/10 bg-ink-950/60 px-3 py-2 text-left text-sm text-slate-500 transition hover:border-cyan-400/30 hover:text-slate-300">
          <Search className="h-3.5 w-3.5" />
          <span className="flex-1">Search nodes…</span>
          <span className="kbd">Ctrl K</span>
        </button>
        <div>
          <div className="section-label mb-1.5 flex items-center gap-1.5"><MapIcon className="h-3 w-3" /> Zoom level</div>
          <div className="grid grid-cols-4 gap-0.5 rounded-lg border border-white/10 bg-ink-950/60 p-0.5">
            {LEVELS.map((l) => (
              <button
                key={l.id}
                onClick={() => onLevel(l.id)}
                className={clsx('rounded-md px-1 py-1.5 text-[11px] font-medium transition', level === l.id ? 'bg-gradient-to-b from-cyan-400/25 to-violet-500/20 text-white shadow-[inset_0_0_0_1px_rgba(34,211,238,.35)]' : 'text-slate-400 hover:text-slate-200')}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <Section title={`Files · ${graph.data.files.length}`} open={open.tree} onToggle={() => setOpen((o) => ({ ...o, tree: !o.tree }))} icon={<Folder className="h-3 w-3" />}>
          <div className="pb-2">
            {[...tree.children.values()].sort(sortTree).map((c) => (
              <TreeRow key={c.path} node={c} depth={0} activeFile={activeFile} onOpenFile={onOpenFile} fileLang={fileLang} />
            ))}
          </div>
        </Section>

        <Section title="Filters" open={open.filters} onToggle={() => setOpen((o) => ({ ...o, filters: !o.filters }))} icon={<SlidersHorizontal className="h-3 w-3" />}>
          <div className="space-y-3 px-3 pb-3">
            <div className="space-y-1">
              {langs.map(([l, n]) => (
                <label key={l} className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-0.5 text-xs text-slate-300 hover:bg-white/[0.03]">
                  <input type="checkbox" className="accent-cyan-400" checked={filters.languages.has(l)} onChange={() => onFilters({ ...filters, languages: toggleSet(filters.languages, l) })} />
                  <span className="h-2 w-2 rounded-full" style={{ background: LANG_COLORS[l] }} />
                  <span className="flex-1">{langName(l)}</span>
                  <span className="font-mono text-[10px] text-slate-500">{n}</span>
                </label>
              ))}
            </div>
            <div>
              <div className="mb-1.5 text-[11px] text-slate-500">Edge types</div>
              <div className="flex flex-wrap gap-1">
                {edgeKinds.map(([k, n]) => {
                  const on = filters.edgeKinds.has(k)
                  return (
                    <button key={k} onClick={() => onFilters({ ...filters, edgeKinds: toggleSet(filters.edgeKinds, k) })}
                      className={clsx('inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-[10.5px] transition', on ? 'border-white/15 bg-white/[0.05] text-slate-200' : 'border-white/5 text-slate-600 line-through')}>
                      <span className="h-0.5 w-2.5 rounded" style={{ background: EDGE_COLORS[k] }} />{k}<span className="text-slate-500">{n}</span>
                    </button>
                  )
                })}
              </div>
            </div>
            <label className="flex cursor-pointer items-center justify-between rounded-md px-1 text-xs text-slate-300">
              <span>Hide low-confidence edges</span>
              <button role="switch" aria-checked={filters.hideLowConfidence} onClick={() => onFilters({ ...filters, hideLowConfidence: !filters.hideLowConfidence })}
                className={clsx('relative h-4 w-7 rounded-full transition', filters.hideLowConfidence ? 'bg-cyan-400/70' : 'bg-white/10')}>
                <span className={clsx('absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all', filters.hideLowConfidence ? 'left-3.5' : 'left-0.5')} />
              </button>
            </label>
          </div>
        </Section>

        <Section title="Legend" open={open.legend} onToggle={() => setOpen((o) => ({ ...o, legend: !o.legend }))} icon={<Shapes className="h-3 w-3" />}>
          <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 px-3 pb-3 text-[11px] text-slate-400">
            <LegendItem shape="rr" color={LANG_COLORS.java} label="Java class" />
            <LegendItem shape="hex" color={LANG_COLORS.cobol} label="COBOL paragraph" />
            <LegendItem shape="circle" color={LANG_COLORS.python} label="Python function" />
            <LegendItem shape="barrel" color={LANG_COLORS.sql} label="DB table" />
            <LegendItem shape="tag" color={LANG_COLORS.api} label="REST API" />
            <LegendItem shape="cut" color={LANG_COLORS.cobol} label="Program / file" />
            {(['calls', 'performs', 'reads', 'writes'] as const).map((k) => (
              <span key={k} className="flex items-center gap-2">
                <svg width="18" height="6"><line x1="0" y1="3" x2="18" y2="3" stroke={EDGE_COLORS[k]} strokeWidth="2" strokeDasharray={k === 'reads' ? '4 2' : undefined} /></svg>
                {EDGE_LABELS[k]}
              </span>
            ))}
            <span className="col-span-2 flex items-center gap-2">
              <svg width="18" height="6"><line x1="0" y1="3" x2="18" y2="3" stroke="#64748b" strokeWidth="2" strokeDasharray="3 3" /></svg>
              heuristic link (confidence 0.6)
            </span>
            <span className="col-span-2 mt-1 text-[10.5px] text-slate-500">Size = fan-in · double-click to drill down</span>
          </div>
        </Section>
      </div>
    </aside>
  )
}

function sortTree(a: TreeNode, b: TreeNode) {
  if (!!a.file !== !!b.file) return a.file ? 1 : -1
  return a.name.localeCompare(b.name)
}

function TreeRow({ node, depth, activeFile, onOpenFile, fileLang }: { node: TreeNode; depth: number; activeFile: string | null; onOpenFile: (p: string) => void; fileLang: Map<string, string> }) {
  const [open, setOpen] = useState(depth < 2)
  if (node.file) {
    const lang = fileLang.get(node.file) ?? 'unknown'
    return (
      <button onClick={() => onOpenFile(node.file!)} title={node.file}
        className={clsx('flex w-full items-center gap-1.5 py-[3px] pr-2 text-left text-[12px] transition', activeFile === node.file ? 'bg-cyan-400/10 text-white' : 'text-slate-400 hover:bg-white/[0.03] hover:text-slate-200')}
        style={{ paddingLeft: 12 + depth * 12 }}>
        <LangBadge language={lang} />
        <span className="truncate">{node.name}</span>
      </button>
    )
  }
  return (
    <div>
      <button onClick={() => setOpen(!open)} className="flex w-full items-center gap-1 py-[3px] pr-2 text-left text-[12px] text-slate-300 hover:bg-white/[0.03]" style={{ paddingLeft: 8 + depth * 12 }}>
        {open ? <ChevronDown className="h-3 w-3 text-slate-500" /> : <ChevronRight className="h-3 w-3 text-slate-500" />}
        {open ? <FolderOpen className="h-3.5 w-3.5 text-slate-500" /> : <Folder className="h-3.5 w-3.5 text-slate-500" />}
        <span className="truncate">{node.name}</span>
      </button>
      {open && [...node.children.values()].sort(sortTree).map((c) => <TreeRow key={c.path} node={c} depth={depth + 1} activeFile={activeFile} onOpenFile={onOpenFile} fileLang={fileLang} />)}
    </div>
  )
}

function Section({ title, open, onToggle, icon, children }: { title: string; open: boolean; onToggle: () => void; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="border-b border-white/[0.05]">
      <button onClick={onToggle} className="section-label flex w-full items-center gap-1.5 px-3 py-2.5 hover:text-slate-300">
        {icon}
        <span className="flex-1 text-left">{title}</span>
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
      </button>
      {open && children}
    </div>
  )
}

function LegendItem({ shape, color, label }: { shape: string; color: string; label: string }) {
  const s = { stroke: color, fill: `${color}55`, strokeWidth: 1.4 }
  return (
    <span className="flex items-center gap-2">
      <svg width="16" height="14" viewBox="0 0 16 14">
        {shape === 'rr' && <rect x="1.5" y="2" width="13" height="10" rx="3" {...s} />}
        {shape === 'hex' && <polygon points="4,1.5 12,1.5 15,7 12,12.5 4,12.5 1,7" {...s} />}
        {shape === 'circle' && <circle cx="8" cy="7" r="5.5" {...s} />}
        {shape === 'barrel' && <path d="M2 3 Q8 0 14 3 L14 11 Q8 14 2 11 Z" {...s} />}
        {shape === 'tag' && <path d="M1.5 2 L11 2 L15 7 L11 12 L1.5 12 Z" {...s} />}
        {shape === 'cut' && <path d="M4 2 L12 2 L15 5 L15 9 L12 12 L4 12 L1 9 L1 5 Z" {...s} />}
      </svg>
      {label}
    </span>
  )
}
