import { useBackendStatus, API_URL } from '../lib/api'
import clsx from 'clsx'

/** One status indicator for the whole app: where the analysis runs. */
export function BackendPill({ compact = false }: { compact?: boolean }) {
  const s = useBackendStatus()
  const map = {
    checking: { dot: 'bg-slate-400 animate-pulse', text: 'Connecting', cls: 'text-slate-400' },
    waking: { dot: 'bg-signal animate-pulse', text: 'Waking server', cls: 'text-signal' },
    live: { dot: 'bg-lang-sql', text: 'Server', cls: 'text-slate-300' },
    offline: { dot: 'bg-cyan-400', text: 'In-browser', cls: 'text-slate-300' },
  }[s]
  return (
    <span
      className={clsx('inline-flex items-center gap-1.5 text-[12px]', map.cls)}
      title={
        s === 'offline'
          ? API_URL
            ? 'Server unreachable: the analysis runs in your browser on the bundled sample.'
            : 'No server configured: the analysis runs in your browser on the bundled sample.'
          : s === 'live'
            ? `Analysis server: ${API_URL}`
            : 'Free-tier servers sleep when idle; the demo keeps working while it wakes up.'
      }
    >
      <span className={clsx('h-1.5 w-1.5 rounded-full', map.dot)} />
      {!compact && map.text}
    </span>
  )
}
