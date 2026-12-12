import { useEffect, useState } from 'react'
import clsx from 'clsx'
import type { Analysis } from '../lib/analysis'
import { getInsights } from '../lib/analysis'
import type { Insights } from '../lib/types'
import { LANG_COLORS, MAP, langName } from '../lib/colors'
import { Block, Panel, sentence } from './ui'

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
  const h = ins.health
  const multi = ins.shared_tables.filter((t) => t.multi_writer)
  const penalties = Object.entries(h.penalties).filter(([, v]) => v > 0)
  const maxFan = Math.max(1, ins.hotspots.fan_in[0]?.fan_in ?? 1)

  return (
    <Panel title="Architecture health" sub="Structural risks found in the graph. Click any finding to show it on the map.">
      <Block>
        <div className="flex items-start gap-5">
          <div className="shrink-0">
            <div className={clsx('font-display text-[40px] font-semibold leading-none tabular', h.score >= 70 ? 'text-lang-sql' : h.score >= 55 ? 'text-signal' : 'text-breach')}>{h.score}</div>
            <div className="mt-1 text-[12px] text-slate-400">out of 100, grade {h.grade}</div>
          </div>
          <table className="flex-1 text-[12.5px]">
            <tbody>
              {penalties.map(([k, v]) => (
                <tr key={k} className="border-b border-rule/40 last:border-0">
                  <td className="py-1 text-slate-300">{sentence(k.replace(/_/g, ' '))}</td>
                  <td className="py-1 text-right text-breach tabular">−{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Block>

      {multi.length > 0 && (
        <Block title="Tables written from more than one language" meta={`${multi.length}`}>
          <ul className="space-y-1">
            {multi.map((t) => (
              <li key={t.id}>
                <button onClick={() => onPick(t.id)} className="flex w-full items-baseline gap-2 rounded px-1.5 py-1 text-left hover:bg-ink-700">
                  <span className="font-mono text-[12.5px] text-slate-100">{t.label}</span>
                  <span className="text-[12px] text-slate-400">written by {t.writer_languages.map(langName).join(' and ')}, read by {t.reader_languages.map(langName).join(', ')}</span>
                </button>
              </li>
            ))}
          </ul>
        </Block>
      )}

      <Block title="Circular dependencies" meta={`${ins.cycles.length}`}>
        {ins.cycles.length === 0 && <Empty text="No cycles found." />}
        <ul className="space-y-1">
          {ins.cycles.map((c, i) => (
            <li key={i}>
              <button onClick={() => onHighlight(c.nodes, 'class')} className="w-full rounded px-1.5 py-1 text-left hover:bg-ink-700">
                <div className="text-[13px] text-slate-200">{[...c.labels, c.labels[0]].join(' → ')}</div>
                <div className="text-[12px] text-slate-500">{c.languages.map(langName).join(', ')}</div>
              </button>
            </li>
          ))}
        </ul>
      </Block>

      <Block title="Never called" meta={`${ins.dead_code.length}`}>
        {ins.dead_code.length === 0 && <Empty text="Every function is referenced." />}
        {ins.dead_code.slice(0, 8).map((d) => (
          <button key={d.id} onClick={() => onPick(d.id)} className="flex w-full items-center gap-2 rounded px-1.5 py-1 text-left hover:bg-ink-700">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: LANG_COLORS[d.language] }} />
            <span className="flex-1 truncate text-[13px] text-slate-200">{d.label}</span>
            <span className="text-[12px] text-slate-500 tabular">{d.loc} lines</span>
          </button>
        ))}
      </Block>

      <Block title="Most depended on" meta="number of callers">
        {ins.hotspots.fan_in.map((x) => (
          <button key={x.id} onClick={() => onPick(x.id)} className="flex w-full items-center gap-3 rounded px-1.5 py-1 text-left hover:bg-ink-700" title={`${x.fan_in} callers, calls ${x.fan_out}, complexity ${x.complexity}`}>
            <span className="w-[42%] truncate text-[13px] text-slate-200">{x.label}</span>
            <span className="relative h-1.5 flex-1 rounded-full bg-ink-700"><span className="absolute inset-y-0 left-0 rounded-full bg-cyan-400/80" style={{ width: `${(x.fan_in / maxFan) * 100}%` }} /></span>
            <span className="w-6 text-right text-[12px] text-slate-300 tabular">{x.fan_in}</span>
          </button>
        ))}
      </Block>

      <Block title="Module coupling">
        <Heatmap ins={ins} />
      </Block>

      {ins.dynamic_nodes.length > 0 && (
        <Block title="Calls resolved only at runtime" meta={`${ins.dynamic_nodes.length}`}>
          {ins.dynamic_nodes.map((d) => (
            <button key={d.id} onClick={() => onPick(d.id)} className="flex w-full items-center gap-2 rounded px-1.5 py-1 text-left hover:bg-ink-700">
              <span className="flex-1 truncate text-[13px] text-slate-200">{d.label}</span>
              <span className="text-[12px] text-slate-500">{d.flags.join(', ')}</span>
            </button>
          ))}
        </Block>
      )}
    </Panel>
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
              <div className="flex items-center gap-1 truncate pr-1 text-right text-[11.5px] text-slate-400" title={m.label}>
                <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: LANG_COLORS[m.language] }} />
                <span className="truncate">{m.label}</span>
              </div>
              {matrix[r].map((v, c) => (
                <div key={c} onMouseEnter={() => setHover({ r, c })} onMouseLeave={() => setHover(null)}
                  className="rounded-[3px] transition-transform hover:scale-125"
                  style={{ width: cell, height: cell, background: v ? `rgba(${MAP.heatOn},${0.15 + 0.85 * (v / max)})` : MAP.heatOff, outline: hover?.r === r && hover?.c === c ? `1px solid ${MAP.heatEdge}` : undefined }} />
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-2 h-4 text-[12px] text-slate-400">
        {hover ? (
          <>
            <span className="text-slate-200">{modules[hover.r].label}</span> → <span className="text-slate-200">{modules[hover.c].label}</span>: {matrix[hover.r][hover.c]} dependencies
          </>
        ) : (
          'Rows depend on columns. Brighter means more references.'
        )}
      </div>
    </div>
  )
}

function Empty({ text }: { text: string }) {
  return <div className="px-1.5 py-1 text-[12.5px] text-slate-500">{text}</div>
}
