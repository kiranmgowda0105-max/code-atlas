import { useState } from 'react'
import { ArrowRight, ChevronDown, ChevronRight, Crosshair, Database, Sparkles, X } from 'lucide-react'
import clsx from 'clsx'
import { motion } from 'framer-motion'
import type { CodeGraph } from '../lib/engine/graph'
import type { ImpactResult } from '../lib/types'
import { LANG_COLORS, MAP, TONE, nodeColor } from '../lib/colors'
import { LangBadge } from './LangIcon'
import { Block, Figure, kindWord, sentence } from './ui'

const RISK_TONE = (score: number) => (score >= 80 ? TONE.bad : score >= 60 ? TONE.high : score >= 35 ? TONE.warn : TONE.ok)

/** Half-dial risk gauge. The number is the reading; the arc only shows the band. */
export function RiskGauge({ score, level }: { score: number; level: string }) {
  const r = 52
  const c = Math.PI * r
  const color = RISK_TONE(score)
  return (
    <div className="relative h-[78px] w-[140px] shrink-0">
      <svg viewBox="0 0 130 72" className="h-full w-full" aria-hidden>
        <path d="M13 65 A52 52 0 0 1 117 65" fill="none" stroke={MAP.track} strokeWidth="9" strokeLinecap="butt" />
        {[0.35, 0.6, 0.8].map((t) => {
          const a = Math.PI * (1 - t)
          return <line key={t} x1={65 + 46 * Math.cos(a)} y1={65 - 46 * Math.sin(a)} x2={65 + 58 * Math.cos(a)} y2={65 - 58 * Math.sin(a)} stroke={MAP.notch} strokeWidth="2" />
        })}
        <motion.path d="M13 65 A52 52 0 0 1 117 65" fill="none" stroke={color} strokeWidth="9" strokeLinecap="butt" strokeDasharray={c}
          initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - score / 100) }} transition={{ duration: 0.8, ease: 'easeOut' }} />
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center">
        <div className="font-display text-[28px] font-semibold leading-none text-white tabular">{score}</div>
        <div className="mt-0.5 text-[12px] font-medium" style={{ color }}>{sentence(level)} risk</div>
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
        <Crosshair className="h-6 w-6 text-slate-500" />
        <div className="text-[14px] font-medium text-slate-200">Select something on the map to see its impact</div>
        <div className="max-w-[300px] text-[13px] text-slate-400">Red marks what may break if it changes, amber what it relies on. Impact follows shared tables into other languages.</div>
        <div className="mt-1 text-[12px] text-slate-500">Select a node, then press <span className="kbd">I</span></div>
      </div>
    )
  }
  const sel = selected ? graph.nodes.get(selected) : undefined
  const isCurrent = result && result.node === selected
  return (
    <div className="flex h-full flex-col">
      <div className="shrink-0 border-b border-rule/70 px-4 py-3">
        {sel && (
          <div className="flex items-center gap-2.5">
            <LangBadge language={sel.language} kind={sel.kind} tags={sel.tags} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[14px] font-medium text-white">{graph.displayName(sel.id)}</div>
              <div className="truncate text-[12px] text-slate-400">{sel.kind}{sel.file ? ` in ${sel.file.split('/').pop()}:${sel.line_start ?? 1}` : ''}</div>
            </div>
            {result && <button className="icon-btn h-7 w-7" onClick={onClear} title="Clear impact (Esc)" aria-label="Clear impact"><X className="h-3.5 w-3.5" /></button>}
          </div>
        )}
        {!isCurrent && (
          <button className="btn-primary mt-3 w-full" onClick={onAnalyze} disabled={loading || !selected}>
            <Crosshair className="h-4 w-4" /> {loading ? 'Tracing impact…' : 'Show impact'}
          </button>
        )}
      </div>
      {loading && (
        <div className="space-y-3 p-4">
          <div className="skeleton h-20" />
          <div className="skeleton h-24" />
        </div>
      )}
      {result && !loading && (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {!isCurrent && <div className="border-b border-rule/50 px-4 py-2 text-[12.5px] text-slate-400">Showing the impact of <span className="text-slate-200">{result.label}</span></div>}
          <Block>
            <div className="flex items-center gap-5">
              <RiskGauge score={result.risk_score} level={result.risk_level} />
              <div className="grid flex-1 grid-cols-2 gap-x-4 gap-y-3">
                <Figure value={result.upstream.length} label="may break" tone="breach" />
                <Figure value={result.downstream.length} label="relied on" tone="signal" />
                <Figure value={result.affected_files.length} label={`files in ${result.modules_affected} modules`} />
                <Figure value={result.tables_affected.length} label="tables" />
              </div>
            </div>
          </Block>

          {result.cross_language.length > 0 && (
            <Block title="How the change crosses languages" meta={`${result.cross_language_hops} hops`}>
              <div className="space-y-1.5">
                {result.cross_language.map((chain, i) => (
                  <div key={i} className="flex flex-wrap items-center gap-1 border-l-2 border-rule pl-2.5">
                    {chain.filter((s, j) => !(s.kind === 'file' && j > 0 && j < chain.length - 1)).map((s, j, arr) => {
                      const c = nodeColor(s.kind, s.language)
                      return (
                        <span key={s.id} className="inline-flex items-center gap-1">
                          <button onClick={() => onPick(s.id)} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[12px] font-medium hover:brightness-125"
                            style={{ color: c, background: `${c}14`, boxShadow: `inset 0 0 0 1px ${c}38` }}>
                            {s.kind === 'table' && <Database className="h-3 w-3" />}
                            {s.label}
                          </button>
                          {j < arr.length - 1 && <ArrowRight className="h-3 w-3 text-slate-500" />}
                        </span>
                      )
                    })}
                  </div>
                ))}
              </div>
            </Block>
          )}

          <Block title="What may break" meta={`${result.upstream.length}, nearest first`}>
            <ImpactList graph={graph} items={result.upstream.slice(0, 40)} onPick={onPick} />
          </Block>

          <Block>
            <button className="flex w-full items-center gap-1.5 text-[13px] font-semibold text-slate-200 hover:text-white" onClick={() => setShowDown(!showDown)} aria-expanded={showDown}>
              {showDown ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              What it relies on <span className="font-normal text-slate-500">{result.downstream.length}</span>
            </button>
            {showDown && <div className="mt-2"><ImpactList graph={graph} items={result.downstream.slice(0, 40)} onPick={onPick} /></div>}
          </Block>

          {result.suggested_tests.length > 0 && (
            <Block title="Tests to run" meta={`${result.suggested_tests.length}`}>
              <ul className="space-y-1.5">
                {result.suggested_tests.map((t, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className={clsx('mt-0.5 w-[60px] shrink-0 text-[11.5px] font-medium', t.kind === 'existing' ? 'text-lang-sql' : t.kind === 'missing' ? 'text-breach' : 'text-slate-400')}>
                      {t.kind === 'existing' ? 'Run' : t.kind === 'missing' ? 'Write' : t.kind === 'batch' ? 'Batch run' : t.kind === 'data' ? 'Data check' : 'API check'}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[13px] text-slate-200">{t.name}</div>
                      <div className="text-[12px] text-slate-500">{t.reason}</div>
                    </div>
                  </li>
                ))}
              </ul>
            </Block>
          )}

          <div className="px-4 py-3">
            <button className="btn-outline w-full text-[13px]" onClick={() => onAsk(`What breaks if I change ${graph.node(result.node).label}?`)}>
              <Sparkles className="h-3.5 w-3.5" /> Explain this impact in plain English
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function ImpactList({ graph, items, onPick }: { graph: CodeGraph; items: { id: string; distance: number }[]; onPick: (id: string) => void }) {
  if (!items.length) return <div className="text-[12.5px] text-slate-500">Nothing found.</div>
  let last = -1
  return (
    <ul>
      {items.map((it) => {
        const n = graph.nodes.get(it.id)
        if (!n) return null
        const head = it.distance !== last
        last = it.distance
        return (
          <li key={it.id}>
            {head && <div className="mb-0.5 mt-1.5 text-[11.5px] text-slate-500 first:mt-0">{it.distance === 1 ? 'Direct' : `${it.distance} steps away`}</div>}
            <button onClick={() => onPick(it.id)} className="flex w-full items-center gap-2 rounded px-1.5 py-1 text-left hover:bg-ink-700">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: n.kind === 'table' ? LANG_COLORS.sql : n.kind === 'api' ? LANG_COLORS.api : LANG_COLORS[n.language] }} />
              <span className="min-w-0 flex-1 truncate text-[13px] text-slate-200">{graph.displayName(it.id)}</span>
              <span className="shrink-0 text-[11.5px] text-slate-500">{n.tags.includes('jcl-step') ? 'job step' : kindWord(n.kind)}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
