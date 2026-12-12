// Language colours are data colours, tuned to read on the blueprint ground.
export const LANG_COLORS: Record<string, string> = {
  java: '#F59E42',
  cobol: '#7AA7FF',
  python: '#E9D25A',
  sql: '#4ED19A',
  jcl: '#C49BFF',
  api: '#F07AB8',
  dataset: '#9FB6CF',
  multi: '#5FB4FF',
  unknown: '#8DA4BF',
}

export const LANG_NAMES: Record<string, string> = {
  java: 'Java',
  cobol: 'COBOL',
  python: 'Python',
  sql: 'SQL',
  jcl: 'JCL',
  multi: 'Multi',
}

export const langName = (l: string) => LANG_NAMES[l] ?? l.charAt(0).toUpperCase() + l.slice(1)

export function nodeColor(kind: string, language: string, tags: string[] = []): string {
  if (kind === 'api') return LANG_COLORS.api
  if (kind === 'table') return tags.includes('dataset') ? LANG_COLORS.dataset : LANG_COLORS.sql
  return LANG_COLORS[language] ?? LANG_COLORS.unknown
}

export const EDGE_COLORS: Record<string, string> = {
  calls: '#7F97B4',
  imports: '#B49BFF',
  performs: '#7AA7FF',
  copies: '#9AA9FF',
  reads: '#4ED19A',
  writes: '#FFB547',
  exposes: '#F07AB8',
  contains: '#294566',
}

export const EDGE_LABELS: Record<string, string> = {
  calls: 'calls / runs',
  imports: 'imports',
  performs: 'PERFORM',
  copies: 'COPY',
  reads: 'reads data',
  writes: 'writes data',
  exposes: 'exposes API',
}

export const IMPACT = { up: '#FF6B5E', down: '#FFB547', origin: '#5FB4FF', hl: '#B49BFF' }
