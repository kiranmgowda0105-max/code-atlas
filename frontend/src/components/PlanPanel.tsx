import { useState } from 'react'
import { ChevronDown, ChevronRight, Database, Globe, Workflow } from 'lucide-react'
import clsx from 'clsx'
import type { Analysis } from '../lib/analysis'
import type { Citation, ModCandidate } from '../lib/types'
import { LANG_COLORS, langName } from '../lib/colors'
import { Block, CodeRef, Empty, Figure, Meter, Panel } from './ui'

/** Modernization plan: service candidates, strangler-fig waves, readiness and seams. */
export function PlanPanel({ analysis, onHighlight, onCite }: {
  analysis: Analysis
  onHighlight: (ids: string[]) => void
  onCite: (c: Citation) => void
}) {
  const plan = analysis.graph.data.extras?.modernize
  const [open, setOpen] = useState<string | null>(null)
  const [unit, setUnit] = useState<string | null>(null)
  if (!plan || !plan.candidates.length) return <Panel title="Migration plan"><Empty>Not enough structure was found to propose a plan.</Empty></Panel>

  const show = (c: ModCandidate) => onHighlight([...c.members.map((m) => m.id), ...c.table_ids])

  return (
    <Panel title="Migration plan" sub="Service candidates grouped by the data they share, in the order a strangler-fig migration would move them.">
      <Block>
        <div className="grid grid-cols-4 gap-3">
          <Figure value={plan.summary.candidates} label="services" />
          <Figure value={plan.summary.waves} label="waves" />
          <Figure value={plan.summary.units} label="units scored" />
          <Figure value={plan.summary.avg_readiness} label="avg readiness" tone={plan.summary.avg_readiness >= 75 ? 'ok' : 'signal'} />
        </div>
      </Block>

      <Block title="Waves">
        <ol className="relative">
          {plan.waves.map((w, wi) => (
            <li key={w.wave} className="relative pb-4 pl-8 last:pb-0">
              {wi < plan.waves.length - 1 && <span className="absolute left-[11px] top-6 bottom-0 w-px bg-rule" aria-hidden />}
              <span className="absolute left-0 top-0 flex h-6 w-6 items-center justify-center rounded-full border border-rule bg-ink-800 font-display text-[12px] font-semibold text-slate-100">{w.wave}</span>
              <div className="text-[12px] leading-snug text-slate-400">{w.rationale}</div>
              <div className="mt-1.5 space-y-1.5">
                {plan.candidates.filter((c) => c.wave === w.wave).map((c) => {
                  const isOpen = open === c.id
                  return (
                    <div key={c.id} className={clsx('rounded border bg-ink-850', isOpen ? 'border-cyan-400/50' : 'border-rule/70')}>
                      <div className="flex items-center gap-2 px-2.5 py-2">
                        <button onClick={() => { setOpen(isOpen ? null : c.id); show(c) }} className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-expanded={isOpen}>
                          {isOpen ? <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />}
                          <span className="truncate text-[13.5px] font-medium text-slate-100">{c.name}</span>
                          <span className="flex shrink-0 gap-1">{c.languages.map((l) => <span key={l} className="h-2 w-2 rounded-full" style={{ background: LANG_COLORS[l] }} title={langName(l)} />)}</span>
                        </button>
                        <Meter value={c.readiness} width={48} />
                      </div>
                      {isOpen && (
                        <div className="space-y-2 border-t border-rule/60 px-3 py-2.5 text-[12.5px]">
                          <div className="flex flex-wrap gap-1">
                            {c.members.map((m) => (
                              <span key={m.id} className="chip"><span className="h-1.5 w-1.5 rounded-full" style={{ background: LANG_COLORS[m.language] }} />{m.label}</span>
                            ))}
                          </div>
                          {c.tables.length > 0 && <p className="text-slate-400"><Database className="mr-1 inline h-3 w-3" />Owns {c.tables.join(', ')}</p>}
                          {c.apis.length > 0 && <p className="text-slate-400"><Globe className="mr-1 inline h-3 w-3" />{c.apis.length} API route{c.apis.length > 1 ? 's' : ''} to put behind the facade</p>}
                          {c.batch_steps.length > 0 && <p className="text-slate-400"><Workflow className="mr-1 inline h-3 w-3" />Started by {c.batch_steps.join(', ')}</p>}
                          {c.contended_tables.map((t) => (
                            <p key={t.table} className="border-l-2 border-signal pl-2 text-slate-300"><span className="font-mono">{t.table}</span> is also written by {t.writers.join(', ')}. Sync it with change-data-capture until one side owns it.</p>
                          ))}
                          {c.note && <p className="text-slate-300">{c.note}</p>}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </li>
          ))}
        </ol>
      </Block>

      <Block title="Seams to cut along" meta={`${plan.seams.length}`}>
        <ul className="space-y-1.5">
          {plan.seams.filter((s) => s.kind !== 'api').concat(plan.seams.filter((s) => s.kind === 'api').slice(0, 4)).map((s) => (
            <li key={s.id} className="flex items-start gap-2 text-[12.5px]">
              <span className={clsx('mt-0.5 w-12 shrink-0 text-[11.5px] font-medium', s.kind === 'data' ? 'text-signal' : 'text-slate-500')}>{s.kind === 'api' ? 'API' : s.kind === 'batch' ? 'Batch' : 'Data'}</span>
              <button className="min-w-0 flex-1 text-left" onClick={() => onHighlight([s.id])}>
                <span className="font-mono text-slate-200">{s.label}</span> <span className="text-slate-400">{s.detail}</span>
              </button>
            </li>
          ))}
          {plan.seams.filter((s) => s.kind === 'api').length > 4 && <li className="pl-14 text-[12px] text-slate-500">and {plan.seams.filter((s) => s.kind === 'api').length - 4} more API routes</li>}
        </ul>
      </Block>

      <Block title="Readiness by unit" meta="lowest first">
        <ul className="divide-y divide-rule/40">
          {[...plan.units].reverse().map((u) => {
            const isOpen = unit === u.id
            return (
              <li key={u.id}>
                <button className="flex w-full items-center gap-2 py-1.5 text-left hover:bg-ink-700/50" onClick={() => { setUnit(isOpen ? null : u.id); onHighlight([u.id]) }} aria-expanded={isOpen}>
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: LANG_COLORS[u.language] }} />
                  <span className="min-w-0 flex-1 truncate text-[13px] text-slate-200">{u.label}</span>
                  <Meter value={u.readiness} width={44} />
                </button>
                {isOpen && (
                  <div className="mb-2 ml-3.5 space-y-1 text-[12.5px]">
                    <p className="text-slate-200">{u.strategy}</p>
                    {u.factors.map((f, i) => (
                      <p key={i} className="flex gap-2 text-slate-400"><span className={clsx('w-8 shrink-0 text-right tabular', f.delta < 0 ? 'text-breach' : 'text-lang-sql')}>{f.delta > 0 ? '+' : ''}{f.delta}</span>{f.label}</p>
                    ))}
                    {u.citation && <CodeRef file={u.citation.file} line={u.citation.line} onClick={() => onCite(u.citation!)} />}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </Block>
    </Panel>
  )
}
