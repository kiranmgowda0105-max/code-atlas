import { useState } from 'react'
import { ArrowRight, ArrowUpRight, ArrowDownRight, Crosshair, FlaskConical, Radar, Sparkles, X, Database, Files, Boxes, ChevronDown, ChevronRight } from 'lucide-react'
import clsx from 'clsx'
import { motion } from 'framer-motion'
import type { CodeGraph } from '../lib/engine/graph'
import type { ImpactResult } from '../lib/types'
import { LANG_COLORS, langName, nodeColor } from '../lib/colors'
import { LangBadge } from './LangIcon'

export function RiskGauge({ score, level }: { score: number; level: string }) {
  const r = 52
  const c = Math.PI * r
  const color = score >= 80 ? '#f43f5e' : score >= 60 ? '#f97316' : score >= 35 ? '#f59e0b' : '#22c55e'
  return (
    <div className="relative mx-auto h-[86px] w-[150px]">
      <svg viewBox="0 0 130 72" className="h-full w-full">
        <path d="M13 65 A52 52 0 0 1 117 65" fill="none" stroke="rgba(255,255,255,.07)" strokeWidth="10" strokeLinecap="round" />
        <motion.path d="M13 65 A52 52 0 0 1 117 65" fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" strokeDasharray={c}
          initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - score / 100) }} transition={{ duration: 1, ease: 'easeOut' }}
          style={{ filter: `drop-shadow(0 0 6px ${color}88)` }} />
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center">
        <div className="text-2xl font-semibold leading-none text-white">{score}</div>
        <div className="mt-1 text-[10.5px] font-semibold uppercase tracking-wider" style={{ color }}>{level} risk</div>
      </div>
    </div>
  )
}

export function ImpactPanel({ graph, selected, result, loading, onAnalyze, onClear, onPick, onAsk }: {
  graph: CodeGraph
  selected: string | null
  result: ImpactResult | null
  loading: boolean
  onAnalyze: () => void
  onClear: () => void
  onPick: (id: string) => void
  onAsk: (q: string) => void
}) {
  const [showDown, setShowDown] = useState(false)
  if (!selected && !result) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/10 ring-1 ring-rose-400/25"><Radar className="h-5 w-5 text-rose-300" /></div>
        <div className="text-sm font-medium text-slate-200">Select a node to analyze its impact</div>
        <div className="max-w-[270px] text-xs text-slate-500">Upstream dependents pulse red, downstream dependencies amber, and data flow is followed through shared tables into other languages.</div>
        <div className="mt-1 text-[11px] text-slate-500">Shortcut: select a node, press <span className="kbd">I</span></div>
      </div>
    )
  }
  const sel = selected ? graph.nodes.get(selected) : undefined
  const isCurrent = result && result.node === selected
  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-white/[0.06] p-3">
        {sel && (
          <div className="flex items-center gap-2">
            <LangBadge language={sel.language} kind={sel.kind} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-white">{graph.displayName(sel.id)}</div>
              <div className="truncate font-mono text-[10.5px] text-slate-500">{sel.kind}{sel.file ? ` · ${sel.file.split('/').pop()}:${sel.line_start ?? 1}` : ''}</div>
            </div>
            {result && <button className="icon-btn h-7 w-7" onClick={onClear} title="Clear impact (Esc)"><X className="h-3.5 w-3.5" /></button>}
          </div>
        )}
        {!isCurrent && (
          <button className="btn-primary mt-3 w-full" onClick={onAnalyze} disabled={loading || !selected}>
            <Crosshair className="h-4 w-4" /> {loading ? 'Analyzing…' : 'Analyze impact'} <span className="ml-1 rounded bg-ink-950/20 px-1 font-mono text-[10px]">I</span>
          </button>
        )}
      </div>
      {loading && (
        <div className="space-y-3 p-4">
          <div className="skeleton mx-auto h-20 w-36 rounded-full" />
          <div className="grid grid-cols-3 gap-2">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-14" />)}</div>
          <div className="skeleton h-24" />
        </div>
      )}
      {result && !loading && (
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
          {!isCurrent && <div className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-[11px] text-slate-400">Showing impact of <span className="text-slate-200">{result.label}</span></div>}
          <div className="glass rounded-xl p-3">
            <RiskGauge score={result.risk_score} level={result.risk_level} />
            <div className="mt-3 grid grid-cols-3 gap-2">
              <Tile icon={<Boxes className="h-3.5 w-3.5" />} value={result.modules_affected} label="modules" />
              <Tile icon={<Files className="h-3.5 w-3.5" />} value={result.affected_files.length} label="files" />
              <Tile icon={<Database className="h-3.5 w-3.5" />} value={result.tables_affected.length} label="DB tables" />
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1"><ArrowUpRight className="h-3 w-3 text-rose-400" />{result.upstream.length} upstream</span>·
              <span className="inline-flex items-center gap-1"><ArrowDownRight className="h-3 w-3 text-amber-400" />{result.downstream.length} downstream</span>·
              <span>{result.cross_language_hops} cross-language hops</span>
            </div>
          </div>

          {result.cross_language.length > 0 && (
            <div>
              <div className="section-label mb-2">Cross-language ripple</div>
              <div className="space-y-2">
                {result.cross_language.map((chain, i) => (
                  <motion.div key={i} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.08 }} className="flex flex-wrap items-center gap-1 rounded-lg border border-white/[0.07] bg-white/[0.02] p-2">
                    {chain.filter((s, j) => !(s.kind === 'file' && j > 0 && j < chain.length - 1)).map((s, j, arr) => (
                      <span key={s.id} className="inline-flex items-center gap-1">
                        <button onClick={() => onPick(s.id)} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium transition hover:brightness-125"
                          style={{ color: nodeColor(s.kind, s.language), background: `${nodeColor(s.kind, s.language)}18`, boxShadow: `inset 0 0 0 1px ${nodeColor(s.kind, s.language)}40` }}>
                          {s.kind === 'table' && <Database className="h-3 w-3" />}
                          {s.label}
                        </button>
                        {j < arr.length - 1 && <ArrowRight className="h-3 w-3 text-slate-600" />}
                      </span>
                    ))}
                  </motion.div>
                ))}
              </div>
              <div className="mt-1.5 text-[10.5px] text-slate-500">{result.languages_affected.map(langName).join(' → ')} · one change, many languages</div>
            </div>
          )}

          <div>
            <div className="section-label mb-2 flex items-center gap-1.5"><ArrowUpRight className="h-3 w-3 text-rose-400" /> Upstream: what may break ({result.upstream.length})</div>
            <ImpactList graph={graph} items={result.upstream.slice(0, 40)} onPick={onPick} color="#f43f5e" />
          </div>

          <div>
            <button className="section-label mb-2 flex items-center gap-1.5 hover:text-slate-300" onClick={() => setShowDown(!showDown)}>
              {showDown ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
              <ArrowDownRight className="h-3 w-3 text-amber-400" /> Downstream: what it depends on ({result.downstream.length})
            </button>
            {showDown && <ImpactList graph={graph} items={result.downstream.slice(0, 40)} onPick={onPick} color="#f59e0b" />}
          </div>

          {result.suggested_tests.length > 0 && (
            <div>
              <div className="section-label mb-2 flex items-center gap-1.5"><FlaskConical className="h-3 w-3" /> Suggested tests</div>
              <div className="space-y-1">
                {result.suggested_tests.map((t, i) => (
                  <div key={i} className="flex items-start gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-2.5 py-1.5">
                    <span className={clsx('mt-1 h-1.5 w-1.5 shrink-0 rounded-full', t.kind === 'existing' ? 'bg-emerald-400' : t.kind === 'missing' ? 'bg-rose-400' : t.kind === 'batch' ? 'bg-blue-400' : t.kind === 'data' ? 'bg-green-400' : 'bg-pink-400')} />
                    <div className="min-w-0">
                      <div className="text-[12px] text-slate-200">{t.name}</div>
                      <div className="text-[10.5px] text-slate-500">{t.reason}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <button className="btn-outline w-full text-xs" onClick={() => onAsk(`What breaks if I change ${graph.node(result.node).label}?`)}>
            <Sparkles className="h-3.5 w-3.5 text-violet-300" /> Explain this impact with Copilot
          </button>
        </div>
      )}
    </div>
  )
}

function Tile({ icon, value, label }: { icon: React.ReactNode; value: number; label: string }) {
  return (
    <div className="rounded-lg border border-white/[0.06] bg-ink-950/50 px-2 py-2 text-center">
      <div className="flex items-center justify-center gap-1 text-slate-500">{icon}</div>
      <div className="mt-0.5 text-lg font-semibold leading-none text-white">{value}</div>
      <div className="mt-0.5 text-[10px] text-slate-500">{label}</div>
    </div>
  )
}

function ImpactList({ graph, items, onPick, color }: { graph: CodeGraph; items: { id: string; distance: number }[]; onPick: (id: string) => void; color: string }) {
  if (!items.length) return <div className="text-xs text-slate-500">Nothing.</div>
  return (
    <div className="space-y-px">
      {items.map((it) => {
        const n = graph.nodes.get(it.id)
        if (!n) return null
        return (
          <button key={it.id} onClick={() => onPick(it.id)} className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-white/[0.04]">
            <span className="w-7 shrink-0 font-mono text-[10px]" style={{ color }}>hop {it.distance}</span>
            <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: n.kind === 'table' ? LANG_COLORS.sql : n.kind === 'api' ? LANG_COLORS.api : LANG_COLORS[n.language] }} />
            <span className="min-w-0 flex-1 truncate text-[12px] text-slate-300">{graph.displayName(it.id)}</span>
            <span className="shrink-0 text-[10px] text-slate-600">{n.kind}</span>
          </button>
        )
      })}
    </div>
  )
}
