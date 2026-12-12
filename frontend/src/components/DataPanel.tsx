import { useMemo, useState } from 'react'
import clsx from 'clsx'
import type { Analysis } from '../lib/analysis'
import type { Citation } from '../lib/types'
import { LANG_COLORS, TONE, langName } from '../lib/colors'
import { Block, CodeRef, Empty, Panel, kindWord } from './ui'

// colours are read from the active theme each render
const OP_STYLE: Record<string, { readonly color: string; word: string }> = {
  C: { get color() { return TONE.ok }, word: 'creates' },
  R: { get color() { return TONE.muted }, word: 'reads' },
  U: { get color() { return TONE.warn }, word: 'updates' },
  D: { get color() { return TONE.bad }, word: 'deletes' },
}

/** CRUD matrix: which program creates, reads, updates or deletes which table or dataset. */
export function DataPanel({ analysis, onCite, onHighlight }: {
  analysis: Analysis
  onCite: (c: Citation) => void
  onHighlight: (ids: string[]) => void
}) {
  const g = analysis.graph
  const m = g.data.extras?.crud
  const [sel, setSel] = useState<{ program: string; table: string } | null>(null)
  const [showDatasets, setShowDatasets] = useState(true)
  const cell = useMemo(() => new Map((m?.cells ?? []).map((c) => [`${c.program}|${c.table}`, c])), [m])

  if (!m || !m.cells.length) return <Panel title="Data access"><Empty>No SQL or dataset access was found in this codebase.</Empty></Panel>
  const tables = m.tables.filter((t) => showDatasets || t.kind === 'table')
  const programs = m.programs.filter((p) => tables.some((t) => cell.has(`${p.id}|${t.id}`)))
  const picked = sel ? cell.get(`${sel.program}|${sel.table}`) : null
  const flagged = m.per_table.filter((t) => t.flags.includes('multi-language writers'))
  const short = (label: string) => (label.length > 14 ? label.split('.').slice(-2).join('.') : label)

  return (
    <Panel title="Data access" sub={<>Who creates, reads, updates and deletes each table. Click a cell for the exact statements.</>}
      actions={m.tables.some((t) => t.kind === 'dataset') && (
        <label className="flex shrink-0 cursor-pointer items-center gap-1.5 pt-0.5 text-[12px] text-slate-400">
          <input type="checkbox" className="accent-cyan-400" checked={showDatasets} onChange={(e) => setShowDatasets(e.target.checked)} /> Datasets
        </label>
      )}>
      {flagged.length > 0 && (
        <Block title="Tables written from more than one language" meta={`${flagged.length} of ${m.per_table.filter((t) => t.kind === 'table').length}`}>
          <div className="space-y-1.5">
            {flagged.map((t) => (
              <button key={t.table} onClick={() => onHighlight([t.table, ...t.creators, ...t.updaters, ...t.deleters])}
                className="flex w-full items-center gap-2 border-l-2 border-signal bg-signal/[0.06] px-3 py-1.5 text-left hover:bg-signal/[0.1]">
                <span className="font-mono text-[12.5px] text-slate-100">{t.label}</span>
                <span className="text-[12px] text-slate-400">written by {t.writer_languages.map(langName).join(' and ')}</span>
                <span className="ml-auto text-[12px] text-cyan-300">Show writers</span>
              </button>
            ))}
          </div>
        </Block>
      )}

      <div className="overflow-x-auto px-2 py-3">
        <table className="border-separate border-spacing-0 text-[12px]">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-ink-900 px-2 pb-2 text-left align-bottom text-[12px] font-medium text-slate-400">Program</th>
              {tables.map((t) => (
                <th key={t.id} className="h-[104px] w-9 min-w-9 px-0 pb-2 align-bottom">
                  <button onClick={() => onHighlight([t.id, ...m.cells.filter((c) => c.table === t.id).map((c) => c.program)])}
                    className="mx-auto block max-h-[100px] truncate font-mono text-[11.5px] font-normal text-slate-300 hover:text-cyan-200 [writing-mode:vertical-rl] rotate-180"
                    title={t.label}>
                    {short(t.label)}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {programs.map((p) => (
              <tr key={p.id} className="group">
                <th className="sticky left-0 z-10 max-w-[150px] bg-ink-900 px-2 py-0 text-left font-normal group-hover:bg-ink-800">
                  <button className="flex max-w-full items-center gap-1.5 py-1 text-left" onClick={() => onHighlight([p.id])} title={p.label}>
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: LANG_COLORS[p.language] }} />
                    <span className="truncate text-[12.5px] text-slate-200">{p.label}</span>
                  </button>
                </th>
                {tables.map((t) => {
                  const c = cell.get(`${p.id}|${t.id}`)
                  const active = sel?.program === p.id && sel?.table === t.id
                  return (
                    <td key={t.id} className="border-l border-t border-rule/40 p-0 text-center">
                      {c ? (
                        <button onClick={() => setSel(active ? null : { program: p.id, table: t.id })} aria-pressed={active}
                          title={`${p.label} ${c.ops.split('').map((o) => OP_STYLE[o].word).join(', ')} ${t.label}`}
                          className={clsx('flex h-7 w-9 items-center justify-center gap-px font-mono text-[11.5px] font-semibold', active ? 'bg-cyan-400/25 ring-1 ring-inset ring-cyan-400' : 'hover:bg-ink-700')}>
                          {c.ops.split('').map((o) => <span key={o} style={{ color: OP_STYLE[o].color }}>{o}</span>)}
                        </button>
                      ) : <span className="block h-7 w-9" />}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 px-2 text-[12px] text-slate-400">
          {Object.entries(OP_STYLE).map(([k, v]) => <span key={k}><span className="font-mono font-semibold" style={{ color: v.color }}>{k}</span> {v.word}</span>)}
        </div>
      </div>

      {picked && (
        <Block title={<>{g.displayName(picked.program)} <span className="font-normal text-slate-400">on</span> <span className="font-mono">{g.node(picked.table)?.label}</span></>}>
          <ul className="space-y-1">
            {picked.evidence.map((ev, i) => (
              <li key={i} className="flex items-center gap-2 text-[12.5px]">
                <span className="w-14 shrink-0 font-mono font-semibold">{ev.ops.split('').map((o) => <span key={o} style={{ color: OP_STYLE[o].color }}>{o}</span>)}</span>
                <span className="min-w-0 flex-1 truncate text-slate-300">{ev.label}</span>
                <CodeRef file={ev.file} line={ev.line} onClick={() => ev.file && onCite({ file: ev.file, line: ev.line ?? 1, node_id: ev.node_id, label: '' })} />
              </li>
            ))}
          </ul>
        </Block>
      )}

      <Block title="Per table">
        <div className="space-y-2.5">
          {m.per_table.filter((t) => showDatasets || t.kind === 'table').map((t) => (
            <div key={t.table} className="text-[12.5px]">
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-slate-100">{t.label}</span>
                <span className="text-[11.5px] text-slate-500">{kindWord(t.kind)}</span>
                {t.flags.filter((f) => f !== 'multi-language writers').map((f) => <span key={f} className="text-[11.5px] text-slate-400">{f}</span>)}
              </div>
              <div className="mt-0.5 text-slate-400">
                {(['creators', 'updaters', 'deleters', 'readers'] as const).filter((k) => t[k].length).map((k) => (
                  <span key={k} className="mr-3"><span className="text-slate-500">{k === 'creators' ? 'Created by' : k === 'updaters' ? 'Updated by' : k === 'deleters' ? 'Deleted by' : 'Read by'}</span> {t[k].map((p) => g.displayName(p)).join(', ')}</span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Block>
    </Panel>
  )
}
