import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'

type Kind = 'success' | 'error' | 'info'
interface Toast {
  id: number
  kind: Kind
  title: string
  body?: string
}
interface Ctx {
  toast: (kind: Kind, title: string, body?: string) => void
}
const ToastCtx = createContext<Ctx>({ toast: () => {} })
export const useToast = () => useContext(ToastCtx)

let seq = 0
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const dismiss = (id: number) => setToasts((t) => t.filter((x) => x.id !== id))
  const toast = useCallback((kind: Kind, title: string, body?: string) => {
    const id = ++seq
    setToasts((t) => [...t.slice(-3), { id, kind, title, body }])
    setTimeout(() => dismiss(id), kind === 'error' ? 6500 : 4000)
  }, [])
  const icons = {
    success: <CheckCircle2 className="h-4 w-4 text-emerald-400" />,
    error: <AlertTriangle className="h-4 w-4 text-rose-400" />,
    info: <Info className="h-4 w-4 text-cyan-400" />,
  }
  return (
    <ToastCtx.Provider value={{ toast }}>
      {children}
      <div className="pointer-events-none fixed bottom-10 right-4 z-[100] flex w-[340px] flex-col gap-2">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 40 }}
              className="glass-strong pointer-events-auto flex items-start gap-3 rounded-xl p-3"
              role="status"
            >
              <div className="mt-0.5">{icons[t.kind]}</div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-slate-100">{t.title}</div>
                {t.body && <div className="mt-0.5 text-xs text-slate-400">{t.body}</div>}
              </div>
              <button className="text-slate-500 hover:text-slate-200" onClick={() => dismiss(t.id)} aria-label="Dismiss">
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  )
}
