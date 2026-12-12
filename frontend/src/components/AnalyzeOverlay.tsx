import { AnimatePresence, motion } from 'framer-motion'
import { Check, Loader2, X, AlertTriangle } from 'lucide-react'
import clsx from 'clsx'

export interface Step {
  label: string
  detail?: string
  status: 'pending' | 'active' | 'done' | 'error'
}

export function AnalyzeOverlay({ open, title, steps, onCancel }: { open: boolean; title: string; steps: Step[]; onCancel?: () => void }) {
  const done = steps.filter((s) => s.status === 'done').length
  const pct = Math.round((done / Math.max(1, steps.length)) * 100)
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/80 p-6 backdrop-blur-md" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div
            initial={{ y: 20, scale: 0.97, opacity: 0 }}
            animate={{ y: 0, scale: 1, opacity: 1 }}
            exit={{ y: 10, opacity: 0 }}
            transition={{ type: 'spring', damping: 24, stiffness: 260 }}
            className="glass-strong relative w-full max-w-xl overflow-hidden rounded-lg"
          >
            <div className="absolute inset-x-0 top-0 h-px bg-cyan-400/60" />
            <div className="flex items-center justify-between px-6 pt-5">
              <div>
                <div className="text-lg font-semibold text-white">{title}</div>
                <div className="mt-0.5 text-[13px] text-slate-400">{done} of {steps.length} steps done</div>
              </div>
              {onCancel && (
                <button className="icon-btn" onClick={onCancel} aria-label="Cancel">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <div className="mt-3 space-y-1 px-6 pb-5">
              {steps.map((s, i) => (
                <motion.div key={i} initial={{ opacity: 0, x: -6 }} animate={{ opacity: s.status === 'pending' ? 0.45 : 1, x: 0 }} className="flex items-start gap-3 py-1.5">
                  <div className="mt-0.5 flex h-5 w-5 items-center justify-center">
                    {s.status === 'done' && <Check className="h-4 w-4 text-lang-sql" />}
                    {s.status === 'active' && <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />}
                    {s.status === 'pending' && <span className="h-1.5 w-1.5 rounded-full bg-slate-600" />}
                    {s.status === 'error' && <AlertTriangle className="h-4 w-4 text-breach" />}
                  </div>
                  <div className="min-w-0">
                    <div className={clsx('text-sm', s.status === 'active' ? 'text-white' : s.status === 'error' ? 'text-breach' : 'text-slate-300')}>{s.label}</div>
                    {s.detail && <div className="mt-0.5 text-[12px] text-slate-500">{s.detail}</div>}
                  </div>
                </motion.div>
              ))}
            </div>
            <div className="h-1 w-full bg-ink-850">
              <motion.div className="h-full bg-cyan-400" animate={{ width: `${pct}%` }} transition={{ duration: 0.4 }} />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
