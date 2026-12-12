import type { ReactNode } from 'react'
import clsx from 'clsx'
import { TONE } from '../lib/colors'

/** Inspector panel frame: a title row, then a scrolling body divided by rules. */
export function Panel({ title, sub, actions, children }: { title: string; sub?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-start gap-3 border-b border-rule/70 px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="panel-title">{title}</h2>
          {sub && <div className="mt-0.5 text-[12.5px] text-slate-400">{sub}</div>}
        </div>
        {actions}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </div>
  )
}

export function Block({ title, meta, children, className }: { title?: ReactNode; meta?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={clsx('border-b border-rule/50 px-4 py-3.5', className)}>
      {title && (
        <div className="mb-2.5 flex items-baseline gap-2">
          <h3 className="text-[13px] font-semibold text-slate-200">{title}</h3>
          {meta && <span className="text-[12px] text-slate-500">{meta}</span>}
        </div>
      )}
      {children}
    </section>
  )
}

export function Figure({ value, label, tone }: { value: ReactNode; label: string; tone?: 'signal' | 'breach' | 'ok' }) {
  return (
    <div className="min-w-0">
      <div className={clsx('font-display text-[22px] font-semibold leading-none tabular', tone === 'signal' ? 'text-signal' : tone === 'breach' ? 'text-breach' : tone === 'ok' ? 'text-lang-sql' : 'text-slate-100')}>{value}</div>
      <div className="mt-1 text-[12px] text-slate-400">{label}</div>
    </div>
  )
}

/** 0-100 bar. Colour encodes the band, the number is always printed beside it. */
export function Meter({ value, width = 64 }: { value: number; width?: number }) {
  const tone = value >= 75 ? TONE.ok : value >= 55 ? TONE.warn : TONE.bad
  return (
    <span className="inline-flex items-center gap-2">
      <span className="relative h-1.5 overflow-hidden rounded-full bg-ink-600" style={{ width }}>
        <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.max(4, value)}%`, background: tone }} />
      </span>
      <span className="tabular text-[12px] text-slate-300">{value}</span>
    </span>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="px-4 py-10 text-center text-[13px] text-slate-400">{children}</div>
}

export function CodeRef({ file, line, onClick }: { file?: string | null; line?: number | null; onClick?: () => void }) {
  if (!file) return null
  const label = `${file.split('/').pop()}${line ? `:${line}` : ''}`
  return (
    <button onClick={onClick} className="rounded border border-cyan-400/30 bg-cyan-400/[0.08] px-1.5 py-px font-mono text-[11px] text-cyan-200 hover:border-cyan-300/70 hover:text-white" title={`Open ${file}${line ? ` at line ${line}` : ''}`}>
      {label}
    </button>
  )
}

export const sentence = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

const KIND_NAMES: Record<string, string> = { api: 'API route', paragraph: 'COBOL paragraph', table: 'Table' }
/** A node kind as people say it: "API route", not "Api". */
export const kindName = (k: string) => KIND_NAMES[k] ?? sentence(k)
/** The same, for running text and lowercase meta columns: "function", "API route". */
export const kindWord = (k: string) => (k === 'api' ? 'API route' : k)
