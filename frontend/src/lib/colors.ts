export const LANG_COLORS: Record<string, string> = {
  java: '#f89820',
  cobol: '#3b82f6',
  python: '#facc15',
  sql: '#22c55e',
  api: '#ec4899',
  multi: '#22d3ee',
  unknown: '#94a3b8',
}

export const LANG_NAMES: Record<string, string> = {
  java: 'Java',
  cobol: 'COBOL',
  python: 'Python',
  sql: 'SQL',
  multi: 'Multi',
}

export const langName = (l: string) => LANG_NAMES[l] ?? l.charAt(0).toUpperCase() + l.slice(1)

export function nodeColor(kind: string, language: string): string {
  if (kind === 'api') return LANG_COLORS.api
  if (kind === 'table') return LANG_COLORS.sql
  return LANG_COLORS[language] ?? LANG_COLORS.unknown
}

export const EDGE_COLORS: Record<string, string> = {
  calls: '#64748b',
  imports: '#8b5cf6',
  performs: '#60a5fa',
  copies: '#818cf8',
  reads: '#34d399',
  writes: '#f59e0b',
  exposes: '#ec4899',
  contains: '#334155',
}

export const EDGE_LABELS: Record<string, string> = {
  calls: 'calls',
  imports: 'imports',
  performs: 'PERFORM',
  copies: 'COPY',
  reads: 'reads table',
  writes: 'writes table',
  exposes: 'exposes API',
}
