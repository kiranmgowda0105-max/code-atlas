import { LANG_COLORS } from '../lib/colors'

const LABELS: Record<string, string> = { java: 'J', cobol: 'CB', python: 'Py', sql: 'DB', api: 'API', jcl: 'JCL', dataset: 'DS' }

export function LangBadge({ language, kind, tags }: { language: string; kind?: string; tags?: string[] }) {
  const key = kind === 'table' ? (tags?.includes('dataset') ? 'dataset' : 'sql') : kind === 'api' ? 'api' : language
  const color = LANG_COLORS[key] ?? LANG_COLORS.unknown
  return (
    <span
      className="inline-flex h-4 min-w-[18px] shrink-0 items-center justify-center rounded px-1 font-mono text-[9px] font-semibold leading-none"
      style={{ color, background: `${color}1f`, boxShadow: `inset 0 0 0 1px ${color}40` }}
    >
      {LABELS[key] ?? key.slice(0, 2).toUpperCase()}
    </span>
  )
}

export function LangDot({ language, size = 8 }: { language: string; size?: number }) {
  return <span className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, background: LANG_COLORS[language] ?? LANG_COLORS.unknown }} />
}
