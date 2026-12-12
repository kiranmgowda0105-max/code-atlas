import { useMemo, useState } from 'react'
import { AlertTriangle, ChevronDown, ChevronRight, Search } from 'lucide-react'
import clsx from 'clsx'
import type { Analysis } from '../lib/analysis'
import type { Citation, Rule } from '../lib/types'
import { LANG_COLORS, langName } from '../lib/colors'
import { Block, CodeRef, Empty, Panel, sentence } from './ui'

const CAT_ORDER = ['calculation', 'decision table', 'validation', 'fallback', 'scoring', 'threshold', 'scheduling', 'guard', 'condition', 'error handling']

export function RulesPanel({ analysis, onCite, onHighlight }: {
  analysis: Analysis
  onCite: (c: Citation) => void
  onHighlight: (ids: string[]) => void
}) {
  const g = analysis.graph
  const data = g.data.extras?.rules
  const [cat, setCat] = useState<string>('all')
  const [technical, setTechnical] = useState(false)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<string | null>(null)

  const byId = useMemo(() => new Map((data?.rules ?? []).map((r) => [r.id, r])), [data])
  const visible = useMemo(() => {
    const ql = q.trim().toLowerCase()
    return (data?.rules ?? []).filter((r) => (technical || !r.technical) && (cat === 'all' || r.category === cat)
      && (!ql || (r.text + ' ' + r.owner).toLowerCase().includes(ql)))
  }, [data, cat, technical, q])
  const groups = useMemo(() => {
    const m = new Map<string, Rule[]>()
    for (const r of visible) {
      const owner = r.owner.split('.')[0]
      const arr = m.get(owner) ?? []
      arr.push(r)
      m.set(owner, arr)
    }
    return [...m.entries()]
  }, [visible])

  if (!data) return <Panel title="Business rules"><Empty>No rules could be extracted from this codebase.</Empty></Panel>
  const cats = CAT_ORDER.filter((c) => data.rules.some((r) => r.category === c && (technical || !r.technical)))
  const cite = (r: Rule) => r.file && onCite({ file: r.file, line: r.line, node_id: r.node_id, label: `${r.file.split('/').pop()}:${r.line}` })
  const langs = [...new Set(data.rules.map((r) => r.language))].map(langName).join(', ')

  return (
    <Panel title="Business rules" sub={<>{data.summary.business} rules found in {langs}. Each one links to the line it came from.</>}>
      {(data.duplicates.length > 0 || data.constant_clashes.length > 0) && (
        <Block title="Rules that disagree across languages" meta={`${data.duplicates.length + data.constant_clashes.length} findings`}>
          <div className="space-y-2">
            {data.duplicates.map((d, i) => {
              const rs = d.rules.map((id) => byId.get(id)).filter(Boolean) as Rule[]
              return (
                <div key={i} className="border-l-2 border-signal bg-signal/[0.06] px-3 py-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-signal" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-medium text-slate-100">{d.title}</div>
                      <div className="mt-1 space-y-0.5 text-[12.5px] text-slate-300">{d.notes.slice(1).map((n, j) => <p key={j}>{n}</p>)}</div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {rs.slice(0, 4).map((r) => <CodeRef key={r.id} file={r.file} line={r.line} onClick={() => cite(r)} />)}
                        <button className="ml-auto text-[12px] text-cyan-300 hover:text-cyan-200" onClick={() => onHighlight(rs.map((r) => r.node_id))}>Show on map</button>
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
            {data.constant_clashes.map((k) => (
              <div key={k.value} className="border-l-2 border-signal/60 bg-ink-850 px-3 py-2">
                <div className="text-[13px] text-slate-100"><span className="font-mono text-signal">{k.value}</span> is hard-coded in {k.languages.map((l) => langName(l)).join(' and ')}</div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                  {k.uses.map((u, j) => (
                    <span key={j} className="inline-flex items-center gap-1.5 text-[12px] text-slate-400">
                      <span className="font-mono text-slate-300">{u.name}</span>
                      <CodeRef file={u.file} line={u.line} onClick={() => onCite({ file: u.file, line: u.line, node_id: u.node_id, label: '' })} />
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Block>
      )}

      <div className="sticky top-0 z-10 space-y-2 border-b border-rule/60 bg-ink-850 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input className="input h-8 pl-8 text-[13px]" placeholder="Filter rules, e.g. interest" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter rules" />
          </div>
          <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-[12px] text-slate-400">
            <input type="checkbox" className="accent-cyan-400" checked={technical} onChange={(e) => setTechnical(e.target.checked)} />
            Error handling
          </label>
        </div>
        <div className="flex flex-wrap gap-1">
          {['all', ...cats].map((c) => (
            <button key={c} onClick={() => setCat(c)} aria-pressed={cat === c}
              className={clsx('rounded px-2 py-0.5 text-[12px] transition', cat === c ? 'bg-cyan-400 text-on-accent' : 'text-slate-400 hover:bg-ink-700 hover:text-slate-200')}>
              {c === 'all' ? `All ${visible.length && cat === 'all' ? visible.length : ''}` : sentence(c)}
            </button>
          ))}
        </div>
      </div>

      {groups.length === 0 && <Empty>No rules match. Clear the filter to see all of them.</Empty>}
      {groups.map(([owner, rules]) => (
        <div key={owner} className="border-b border-rule/50">
          <div className="flex items-center gap-2 px-4 pb-1 pt-3">
            <span className="h-2 w-2 rounded-full" style={{ background: LANG_COLORS[rules[0].language] }} />
            <span className="font-mono text-[12.5px] text-slate-200">{owner}</span>
            <span className="text-[11.5px] text-slate-500">{langName(rules[0].language)}</span>
            {rules[0].tables.length > 0 && <span className="ml-auto truncate text-[11.5px] text-slate-500">uses {rules[0].tables.join(', ')}</span>}
          </div>
          <ul className="pb-2">
            {rules.map((r) => {
              const isOpen = open === r.id
              return (
                <li key={r.id}>
                  <div className={clsx('group flex items-start gap-2 px-4 py-1.5 hover:bg-ink-700/60', isOpen && 'bg-ink-700/60')}>
                    <button className="mt-0.5 text-slate-500 hover:text-slate-200" onClick={() => setOpen(isOpen ? null : r.id)} aria-label={isOpen ? 'Hide code' : 'Show code'} aria-expanded={isOpen}>
                      {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                    </button>
                    <button className="min-w-0 flex-1 text-left" onClick={() => { cite(r); setOpen(r.id) }}>
                      <span className="mr-1.5 text-[11.5px] font-medium text-signal/90">{sentence(r.category)}</span>
                      <span className="text-[13px] leading-snug text-slate-200">{r.text}</span>
                    </button>
                    <CodeRef file={r.file} line={r.line} onClick={() => cite(r)} />
                  </div>
                  {isOpen && (
                    <div className="ml-9 mr-4 mb-2 mt-0.5">
                      {r.rows && r.rows.length > 0 && (
                        <table className="mb-2 w-full text-[12px]">
                          <thead><tr className="text-left text-slate-500"><th className="py-1 pr-2 font-medium">When</th><th className="py-1 font-medium">Then</th></tr></thead>
                          <tbody>
                            {r.rows.map((row, i) => (
                              <tr key={i} className="border-t border-rule/50"><td className="py-1 pr-2 font-mono text-slate-300">{row.when}</td><td className="py-1 text-slate-300">{row.then.join(', ')}</td></tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                      <pre className="overflow-x-auto rounded border border-rule/60 bg-ink-950 p-2 font-mono text-[11.5px] leading-relaxed text-slate-300">{r.code}</pre>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </Panel>
  )
}
