import { useEffect, useState } from 'react'
import { AlertTriangle, Database, Flame, GitMerge, HeartPulse, Ghost, Grid3x3, Languages, Zap } from 'lucide-react'
import { motion } from 'framer-motion'
import type { Analysis } from '../lib/analysis'
import { getInsights } from '../lib/analysis'
import type { Insights } from '../lib/types'
import { LANG_COLORS, langName } from '../lib/colors'

export function InsightsPanel({ analysis, onHighlight, onPick }: { analysis: Analysis; onHighlight: (ids: string[], level?: 'class') => void; onPick: (id: string) => void }) {
  const [ins, setIns] = useState<Insights | null>(null)
  useEffect(() => {
    let alive = true
    getInsights(analysis).then((r) => alive && setIns(r))
    return () => {
      alive = false
    }
  }, [analysis])

  if (!ins) {
    return (
      <div className="space-y-3 p-3">
        <div className="skeleton h-28" />
        <div className="grid grid-cols-3 gap-2">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-14" />)}</div>
        <div className="skeleton h-32" />
        <div className="skeleton h-32" />
      </div>
    )
  }
  const s = analysis.graph.stats
  const h = ins.health
  const hColor = h.score >= 85 ? '#22c55e' : h.score >= 70 ? '#84cc16' : h.score >= 55 ? '#f59e0b' : '#f43f5e'
  const multi = ins.shared_tables.filter((t) => t.multi_writer)
  const maxLoc = Math.max(...ins.languages.map((l) => l.loc), 1)
  const totalLoc = ins.languages.reduce((a, l) => a + l.loc, 0) || 1

  return (
    <div className="h-full space-y-3 overflow-y-auto p-3">
      {/* health */}
      <div className="glass flex items-center gap-4 rounded-xl p-4">
        <div className="relative h-20 w-20 shrink-0">
          <svg viewBox="0 0 80 80" className="h-full w-full -rotate-90">
            <circle cx="40" cy="40" r="33" fill="none" stroke="rgba(255,255,255,.07)" strokeWidth="7" />
            <motion.circle cx="40" cy="40" r="33" fill="none" stroke={hColor} strokeWidth="7" strokeLinecap="round" strokeDasharray={2 * Math.PI * 33}
              initial={{ strokeDashoffset: 2 * Math.PI * 33 }} animate={{ strokeDashoffset: 2 * Math.PI * 33 * (1 - h.score / 100) }} transition={{ duration: 1.1, ease: 'easeOut' }} />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <div className="text-xl font-semibold text-white">{h.score}</div>
            <div className="text-[9px] uppercase tracking-wider text-slate-500">grade {h.grade}</div>
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-sm font-medium text-white"><HeartPulse className="h-4 w-4" style={{ color: hColor }} /> Architecture health</div>
          <div className="mt-1.5 space-y-0.5 text-[11px] text-slate-400">
            {Object.entries(h.penalties).filter(([, v]) => v > 0).map(([k, v]) => (
              <div key={k} className="flex justify-between"><span>{k.replace('_', ' ')}</span><span className="font-mono text-rose-300">−{v}</span></div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2">
        {[[s.files, 'files'], [ins.loc.toLocaleString(), 'lines'], [s.nodes, 'nodes'], [s.edges, 'edges']].map(([v, l]) => (
          <div key={l} className="rounded-lg border border-white/[0.06] bg-ink-950/50 px-2 py-2 text-center">
            <div className="text-base font-semibold text-white">{v}</div>
            <div className="text-[10px] text-slate-500">{l}</div>
          </div>
        ))}
      </div>

      {multi.length > 0 && (
        <Card icon={<Database className="h-3.5 w-3.5 text-emerald-400" />} title="Shared tables across languages" badge={`${multi.length}`}>
          {multi.map((t) => (
            <button key={t.id} onClick={() => onPick(t.id)} className="w-full rounded-lg border border-amber-400/20 bg-amber-400/[0.04] p-2 text-left hover:border-amber-400/40">
              <div className="flex items-center gap-2 text-[12px] font-medium text-slate-100">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />{t.label}
                <span className="ml-auto text-[10.5px] font-normal text-slate-400">written by {t.writer_languages.map(langName).join(' + ')}</span>
              </div>
              <div className="mt-1 text-[10.5px] text-slate-500">{t.writers.length} writers · {t.readers.length} readers ({t.reader_languages.map(langName).join(', ')})</div>
            </button>
          ))}
        </Card>
      )}

      <Card icon={<GitMerge className="h-3.5 w-3.5 text-rose-400" />} title="Circular dependencies" badge={`${ins.cycles.length}`}>
        {ins.cycles.length === 0 && <Empty text="No cycles found." />}
        {ins.cycles.map((c, i) => (
          <button key={i} onClick={() => onHighlight(c.nodes, 'class')} className="w-full rounded-lg border border-white/[0.06] bg-white/[0.02] p-2 text-left hover:border-rose-400/40 hover:bg-rose-400/[0.04]">
            <div className="text-[12px] text-slate-200">{[...c.labels, c.labels[0]].join(' → ')}</div>
            <div className="mt-0.5 text-[10.5px] text-slate-500">{c.languages.map(langName).join(', ')} · click to highlight on the map</div>
          </button>
        ))}
      </Card>

      <Card icon={<Ghost className="h-3.5 w-3.5 text-slate-300" />} title="Dead code" badge={`${ins.dead_code.length}`}>
        {ins.dead_code.length === 0 && <Empty text="No unreferenced functions." />}
        {ins.dead_code.slice(0, 8).map((d) => (
          <button key={d.id} onClick={() => onPick(d.id)} className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-white/[0.04]">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: LANG_COLORS[d.language] }} />
            <span className="flex-1 truncate text-[12px] text-slate-300">{d.label}</span>
            <span className="font-mono text-[10px] text-slate-500">{d.loc} loc</span>
          </button>
        ))}
      </Card>

      <Card icon={<Flame className="h-3.5 w-3.5 text-orange-400" />} title="Hotspots (most depended-on)">
        {ins.hotspots.fan_in.map((x) => {
          const max = Math.max(1, ins.hotspots.fan_in[0]?.fan_in ?? 1)
          return (
            <button key={x.id} onClick={() => onPick(x.id)} className="w-full rounded-md px-2 py-1 text-left hover:bg-white/[0.04]" title={`fan-in ${x.fan_in} · fan-out ${x.fan_out} · complexity ${x.complexity}`}>
              <div className="flex items-center justify-between text-[12px]"><span className="truncate text-slate-300">{x.label}</span><span className="font-mono text-[10.5px] text-slate-400">{x.fan_in}</span></div>
              <div className="mt-1 h-1 rounded-full bg-white/[0.05]"><div className="h-1 rounded-full bg-orange-400/80" style={{ width: `${(x.fan_in / max) * 100}%` }} /></div>
            </button>
          )
        })}
      </Card>

      <Card icon={<Grid3x3 className="h-3.5 w-3.5 text-cyan-300" />} title="Module coupling">
        <Heatmap ins={ins} />
      </Card>

      <Card icon={<Languages className="h-3.5 w-3.5 text-violet-300" />} title="Language breakdown">
        <div className="space-y-2">
          {ins.languages.map((l) => (
            <div key={l.language} title={`${langName(l.language)}: ${l.files} files, ${l.loc} lines`}>
              <div className="flex items-center gap-2 text-[12px]">
                <span className="h-2 w-2 rounded-full" style={{ background: LANG_COLORS[l.language] }} />
                <span className="text-slate-200">{langName(l.language)}</span>
                <span className="ml-auto font-mono text-[10.5px] text-slate-400">{l.loc.toLocaleString()} lines · {l.files} files · {Math.round((100 * l.loc) / totalLoc)}%</span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-white/[0.05]">
                <motion.div className="h-1.5 rounded-full" style={{ background: LANG_COLORS[l.language] }} initial={{ width: 0 }} animate={{ width: `${(l.loc / maxLoc) * 100}%` }} transition={{ duration: 0.8 }} />
              </div>
            </div>
          ))}
        </div>
      </Card>

      {ins.dynamic_nodes.length > 0 && (
        <Card icon={<Zap className="h-3.5 w-3.5 text-amber-300" />} title="Runtime-resolved calls" badge={`${ins.dynamic_nodes.length}`}>
          {ins.dynamic_nodes.map((d) => (
            <button key={d.id} onClick={() => onPick(d.id)} className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-white/[0.04]">
              <span className="flex-1 truncate text-[12px] text-slate-300">{d.label}</span>
              <span className="chip text-[10px]">{d.flags.join(', ')}</span>
            </button>
          ))}
        </Card>
      )}
    </div>
  )
}

function Heatmap({ ins }: { ins: Insights }) {
  const { modules, matrix } = ins.coupling
  const [hover, setHover] = useState<{ r: number; c: number } | null>(null)
  if (!modules.length) return <Empty text="No cross-module dependencies." />
  const max = Math.max(1, ...matrix.flat())
  const cell = Math.max(12, Math.min(20, Math.floor(250 / modules.length)))
  return (
    <div>
      <div className="overflow-x-auto">
        <div className="inline-grid gap-[2px]" style={{ gridTemplateColumns: `90px repeat(${modules.length}, ${cell}px)` }}>
          {modules.map((m, r) => (
            <div key={m.id} className="contents">
              <div className="flex items-center gap-1 truncate pr-1 text-right text-[10px] text-slate-400" title={m.label}>
                <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: LANG_COLORS[m.language] }} />
                <span className="truncate">{m.label}</span>
              </div>
              {matrix[r].map((v, c) => (
                <div key={c} onMouseEnter={() => setHover({ r, c })} onMouseLeave={() => setHover(null)}
                  className="rounded-[3px] transition-transform hover:scale-125"
                  style={{ width: cell, height: cell, background: v ? `rgba(34,211,238,${0.15 + 0.85 * (v / max)})` : 'rgba(255,255,255,0.03)', outline: hover?.r === r && hover?.c === c ? '1px solid #fff' : undefined }} />
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-2 h-4 text-[10.5px] text-slate-400">
        {hover ? (
          <>
            <span className="text-slate-200">{modules[hover.r].label}</span> → <span className="text-slate-200">{modules[hover.c].label}</span>: {matrix[hover.r][hover.c]} dependencies
          </>
        ) : (
          'rows depend on columns · brighter = more references'
        )}
      </div>
    </div>
  )
}

function Card({ icon, title, badge, children }: { icon: React.ReactNode; title: string; badge?: string; children: React.ReactNode }) {
  return (
    <div className="glass rounded-xl p-3">
      <div className="mb-2 flex items-center gap-2 text-[12.5px] font-medium text-slate-100">{icon}{title}{badge && <span className="chip ml-auto">{badge}</span>}</div>
      <div className="space-y-1">{children}</div>
    </div>
  )
}

function Empty({ text }: { text: string }) {
  return <div className="px-2 py-1 text-[11.5px] text-slate-500">{text}</div>
}
