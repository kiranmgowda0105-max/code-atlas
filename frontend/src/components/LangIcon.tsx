import { LANG_COLORS } from '../lib/colors'

const LABELS: Record<string, string> = { java: 'J', cobol: 'CB', python: 'Py', sql: 'DB', api: 'API' }

export function LangBadge({ language, kind }: { language: string; kind?: string }) {
  const key = kind === 'table' ? 'sql' : kind === 'api' ? 'api' : language
  const color = LANG_COLORS[key] ?? '#94a3b8'
  return (
    <span
      className="inline-flex h-4 min-w-[18px] shrink-0 items-center justify-center rounded px-1 font-mono text-[8.5px] font-bold leading-none"
      style={{ color, background: `${color}1f`, boxShadow: `inset 0 0 0 1px ${color}40` }}
    >
      {LABELS[key] ?? key.slice(0, 2).toUpperCase()}
    </span>
  )
}

export function LangDot({ language, size = 8 }: { language: string; size?: number }) {
  return <span className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, background: LANG_COLORS[language] ?? '#94a3b8' }} />
}
