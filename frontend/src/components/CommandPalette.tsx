import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CornerDownLeft, Search } from 'lucide-react'
import clsx from 'clsx'
import type { CodeGraph } from '../lib/engine/graph'
import { search } from '../lib/engine/search'
import { LangBadge } from './LangIcon'
import { sentence } from './ui'

const QUICK = ['calcInterest', 'LOANS', 'INTCALC', 'AccountService', 'reconcile', 'STMTGEN']

export function CommandPalette({ open, graph, onClose, onPick }: { open: boolean; graph: CodeGraph; onClose: () => void; onPick: (id: string) => void }) {
  const [q, setQ] = useState('')
  const [idx, setIdx] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const results = useMemo(() => search(graph, q, 30), [graph, q])

  useEffect(() => {
    if (open) {
      setQ('')
      setIdx(0)
      setTimeout(() => inputRef.current?.focus(), 30)
    }
  }, [open])
  useEffect(() => setIdx(0), [q])

  const pick = (id: string) => {
    onPick(id)
    onClose()
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-start justify-center bg-ink-950/60 px-4 pt-[14vh] backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}>
          <motion.div initial={{ y: -10, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: -6, opacity: 0 }} transition={{ duration: 0.15 }}
            className="glass-strong w-full max-w-xl overflow-hidden rounded-lg" onMouseDown={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3 border-b border-rule/60 px-4">
              <Search className="h-4 w-4 text-slate-500" />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Jump to a class, method, COBOL paragraph, table, API…"
                className="h-12 flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(results.length - 1, i + 1)) }
                  else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)) }
                  else if (e.key === 'Enter' && results[idx]) pick(results[idx].id)
                  else if (e.key === 'Escape') onClose()
                }}
              />
              <span className="kbd">Esc</span>
            </div>
            <div className="max-h-[50vh] overflow-y-auto p-1.5">
              {!q && (
                <div className="p-3">
                  <div className="section-label mb-2">Try</div>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK.filter((s) => search(graph, s, 1).length).map((s) => (
                      <button key={s} onClick={() => setQ(s)} className="chip hover:border-cyan-400/40 hover:text-white">{s}</button>
                    ))}
                  </div>
                </div>
              )}
              {q && !results.length && <div className="p-6 text-center text-sm text-slate-500">No nodes match “{q}”.</div>}
              {results.map((r, i) => (
                <button key={r.id} onMouseEnter={() => setIdx(i)} onClick={() => pick(r.id)}
                  className={clsx('flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left', i === idx ? 'bg-cyan-400/10' : 'hover:bg-ink-700')}>
                  <LangBadge language={r.language} kind={r.kind} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm text-slate-100">{r.display}</div>
                    <div className="flex min-w-0 gap-2 text-[12px] text-slate-500"><span className="shrink-0">{sentence(r.kind)}</span>{r.file && <span className="truncate font-mono text-[11.5px] text-slate-400">{r.file}{r.line ? ':' + r.line : ''}</span>}</div>
                  </div>
                  {i === idx && <CornerDownLeft className="h-3.5 w-3.5 text-slate-500" />}
                </button>
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
