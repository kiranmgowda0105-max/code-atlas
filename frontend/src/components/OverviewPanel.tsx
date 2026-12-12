import { useMemo } from 'react'
import { ArrowRight, Play } from 'lucide-react'
import type { Analysis } from '../lib/analysis'
import { insights as localInsights } from '../lib/engine/insights'
import { LANG_COLORS, langName } from '../lib/colors'
import { Block, Figure, Panel } from './ui'

export interface Scenario {
  id: string
  title: string
  detail: string
}

/** First thing a newcomer sees: what this system is, what needs attention, where to start. */
export function OverviewPanel({ analysis, scenarios, onScenario, onTour, onHighlight, onTab }: {
  analysis: Analysis
  scenarios: Scenario[]
  onScenario: (id: string) => void
  onTour?: () => void
  onHighlight: (ids: string[], level?: 'class') => void
  onTab: (tab: 'rules' | 'data' | 'plan' | 'insights') => void
}) {
  const g = analysis.graph
  const s = g.stats
  const ins = useMemo(() => localInsights(g), [g])
  const ex = g.data.extras
  const loc = s.language_loc ?? {}
  const total = Object.values(loc).reduce((a, b) => a + b, 0) || 1
  const langs = Object.entries(loc).sort((a, b) => b[1] - a[1])
  const multi = ins.shared_tables.filter((t) => t.multi_writer)
  const disagreements = (ex?.rules?.duplicates.length ?? 0) + (ex?.rules?.constant_clashes.length ?? 0)

  const attention: { text: string; action: () => void }[] = []
  if (disagreements) attention.push({ text: `${disagreements} business rule${disagreements > 1 ? 's are' : ' is'} implemented in more than one language, with differences`, action: () => onTab('rules') })
  if (multi.length) attention.push({ text: `${multi.length} tables are written from more than one language: ${multi.map((t) => t.label).join(', ')}`, action: () => onTab('data') })
  if (ins.cycles.length) attention.push({ text: `${ins.cycles.length} circular dependencies, e.g. ${ins.cycles[0].labels.join(' and ')}`, action: () => onHighlight(ins.cycles[0].nodes, 'class') })
  if (ins.dead_code.length) attention.push({ text: `${ins.dead_code.length} function${ins.dead_code.length > 1 ? 's are' : ' is'} never called, e.g. ${ins.dead_code[0].label}`, action: () => onHighlight(ins.dead_code.map((d) => d.id)) })

  return (
    <Panel title={g.name} sub={<>{s.files} files and {s.loc.toLocaleString()} lines in {langs.length} languages, mapped in {s.analysis_ms} ms.</>}>
      <Block>
        <div className="flex h-2.5 overflow-hidden rounded-sm" role="img" aria-label="Lines of code by language">
          {langs.map(([l, n]) => <span key={l} style={{ width: `${(100 * n) / total}%`, background: LANG_COLORS[l] }} title={`${langName(l)}: ${n} lines`} />)}
        </div>
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-slate-400">
          {langs.map(([l, n]) => (
            <span key={l} className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: LANG_COLORS[l] }} />{langName(l)} <span className="tabular text-slate-500">{n.toLocaleString()}</span></span>
          ))}
        </div>
        <div className="mt-4 grid grid-cols-4 gap-3">
          <Figure value={ins.health.score} label="health" tone={ins.health.score >= 70 ? 'ok' : 'signal'} />
          <Figure value={ex?.rules?.summary.business ?? 0} label="business rules" />
          <Figure value={ex?.modernize?.summary.candidates ?? 0} label="service candidates" />
          <Figure value={multi.length} label="shared-write tables" tone={multi.length ? 'signal' : undefined} />
        </div>
      </Block>

      {attention.length > 0 && (
        <Block title="Needs attention">
          <ul className="space-y-1">
            {attention.map((a, i) => (
              <li key={i}>
                <button onClick={a.action} className="group flex w-full items-start gap-2 rounded px-2 py-1.5 text-left text-[13px] text-slate-200 hover:bg-ink-700">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-signal" />
                  <span className="flex-1">{a.text}</span>
                  <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500 group-hover:text-cyan-300" />
                </button>
              </li>
            ))}
          </ul>
        </Block>
      )}

      {scenarios.length > 0 && (
        <Block title="Start here" meta="each one sets up the map and the right panel">
          {onTour && (
            <button onClick={onTour} className="btn-primary mb-3 w-full"><Play className="h-4 w-4" /> Take the guided tour</button>
          )}
          <ol className="space-y-1">
            {scenarios.map((sc, i) => (
              <li key={sc.id}>
                <button onClick={() => onScenario(sc.id)} className="group flex w-full items-start gap-3 rounded px-2 py-2 text-left hover:bg-ink-700">
                  <span className="mt-px font-display text-[13px] font-semibold text-slate-500 tabular">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-medium text-slate-100 group-hover:text-white">{sc.title}</span>
                    <span className="block text-[12.5px] text-slate-400">{sc.detail}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </Block>
      )}
    </Panel>
  )
}
