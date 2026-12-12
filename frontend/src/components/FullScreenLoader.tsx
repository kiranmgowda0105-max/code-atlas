import { Logo } from './Logo'

export function FullScreenLoader({ label }: { label: string }) {
  return (
    <div className="blueprint flex h-screen flex-col items-center justify-center gap-4">
      <Logo size={40} />
      <div className="flex items-center gap-2 text-sm text-slate-400">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-cyan-400" />
        {label}
      </div>
    </div>
  )
}
