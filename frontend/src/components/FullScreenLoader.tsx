import { Logo } from './Logo'

export function FullScreenLoader({ label }: { label: string }) {
  return (
    <div className="flex h-screen flex-col items-center justify-center gap-5 bg-ink-950">
      <div className="relative">
        <div className="absolute inset-0 rounded-full bg-cyan-400/30 animate-pulseRing" />
        <Logo size={44} />
      </div>
      <div className="text-sm text-slate-400">{label}…</div>
    </div>
  )
}
