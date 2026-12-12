import { useBackendStatus, API_URL } from '../lib/api'
import clsx from 'clsx'

export function BackendPill({ compact = false }: { compact?: boolean }) {
  const s = useBackendStatus()
  const map = {
    checking: { dot: 'bg-slate-400 animate-pulse', text: 'connecting…', cls: 'text-slate-400 border-white/10' },
    waking: { dot: 'bg-amber-400 animate-pulse', text: 'waking backend…', cls: 'text-amber-300 border-amber-400/25 bg-amber-400/[0.06]' },
    live: { dot: 'bg-emerald-400', text: 'live backend', cls: 'text-emerald-300 border-emerald-400/25 bg-emerald-400/[0.06]' },
    offline: { dot: 'bg-violet-400', text: 'offline demo mode', cls: 'text-violet-300 border-violet-400/25 bg-violet-400/[0.07]' },
  }[s]
  return (
    <span
      className={clsx('inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium', map.cls)}
      title={
        s === 'offline'
          ? API_URL
            ? 'Backend unreachable: everything runs in your browser on the bundled sample.'
            : 'No backend configured: everything runs in your browser on the bundled sample.'
          : s === 'live'
            ? `Connected to ${API_URL}`
            : 'Free-tier servers sleep when idle; the demo keeps working while it wakes up.'
      }
    >
      <span className={clsx('h-1.5 w-1.5 rounded-full', map.dot)} />
      {!compact && map.text}
    </span>
  )
}
