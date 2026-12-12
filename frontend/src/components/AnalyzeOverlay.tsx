import { AnimatePresence, motion } from 'framer-motion'
import { Check, Loader2, X, AlertTriangle } from 'lucide-react'
import clsx from 'clsx'

export interface Step {
  label: string
  detail?: string
  status: 'pending' | 'active' | 'done' | 'error'
}

const STAGES = ['Source', 'Parsers', 'Unified Graph', 'Analysis', 'Atlas']

export function AnalyzeOverlay({ open, title, steps, onCancel }: { open: boolean; title: string; steps: Step[]; onCancel?: () => void }) {
  const done = steps.filter((s) => s.status === 'done').length
  const pct = Math.round((done / Math.max(1, steps.length)) * 100)
  const stage = Math.min(STAGES.length - 1, Math.floor((done / Math.max(1, steps.length)) * STAGES.length))
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/80 p-6 backdrop-blur-md" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div
            initial={{ y: 20, scale: 0.97, opacity: 0 }}
            animate={{ y: 0, scale: 1, opacity: 1 }}
            exit={{ y: 10, opacity: 0 }}
            transition={{ type: 'spring', damping: 24, stiffness: 260 }}
            className="glass-strong relative w-full max-w-xl overflow-hidden rounded-2xl"
          >
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-400/70 to-transparent" />
            <div className="flex items-center justify-between px-6 pt-5">
              <div>
                <div className="section-label">Analyzing</div>
                <div className="mt-1 text-lg font-semibold text-white">{title}</div>
              </div>
              {onCancel && (
                <button className="icon-btn" onClick={onCancel} aria-label="Cancel">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            {/* pipeline */}
            <div className="mt-5 flex items-center gap-1 px-6">
              {STAGES.map((s, i) => (
                <div key={s} className="flex flex-1 items-center gap-1">
                  <div className={clsx('flex-1 rounded-md border px-1.5 py-1 text-center text-[10.5px] font-medium transition-all duration-500',
                    i < stage ? 'border-cyan-400/30 bg-cyan-400/10 text-cyan-200' : i === stage ? 'border-violet-400/50 bg-violet-400/15 text-violet-100 shadow-violet' : 'border-white/10 text-slate-500')}>
                    {s}
                  </div>
                  {i < STAGES.length - 1 && <div className={clsx('h-px w-2 transition-colors', i < stage ? 'bg-cyan-400/60' : 'bg-white/10')} />}
                </div>
              ))}
            </div>
            <div className="space-y-1 px-6 py-5">
              {steps.map((s, i) => (
                <motion.div key={i} initial={{ opacity: 0, x: -6 }} animate={{ opacity: s.status === 'pending' ? 0.45 : 1, x: 0 }} className="flex items-start gap-3 py-1.5">
                  <div className="mt-0.5 flex h-5 w-5 items-center justify-center">
                    {s.status === 'done' && <Check className="h-4 w-4 text-emerald-400" />}
                    {s.status === 'active' && <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />}
                    {s.status === 'pending' && <span className="h-1.5 w-1.5 rounded-full bg-slate-600" />}
                    {s.status === 'error' && <AlertTriangle className="h-4 w-4 text-rose-400" />}
                  </div>
                  <div className="min-w-0">
                    <div className={clsx('text-sm', s.status === 'active' ? 'text-white' : s.status === 'error' ? 'text-rose-300' : 'text-slate-300')}>{s.label}</div>
                    {s.detail && <div className="mt-0.5 font-mono text-[11px] text-slate-500">{s.detail}</div>}
                  </div>
                </motion.div>
              ))}
            </div>
            <div className="h-1 w-full bg-white/[0.04]">
              <motion.div className="h-full bg-gradient-to-r from-cyan-400 to-violet-500" animate={{ width: `${pct}%` }} transition={{ duration: 0.4 }} />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
