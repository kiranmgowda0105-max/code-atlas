// Colours that are drawn rather than styled (map, minimap, inline dots, gauges). Each theme has
// its own set; applyPalette() swaps the values in place, so importers keep the same objects and
// read the active theme on their next render. Light data colours are darker, to hold up on white.
type Pal = Record<string, string>

const LANG_DARK: Pal = {
  java: '#F59E42', cobol: '#7AA7FF', python: '#E9D25A', sql: '#4ED19A', jcl: '#C49BFF', api: '#F07AB8',
  dataset: '#9FB6CF', multi: '#5FB4FF', unknown: '#8DA4BF',
}
const LANG_LIGHT: Pal = {
  java: '#D46B17', cobol: '#3D6FD9', python: '#A88812', sql: '#1C9A67', jcl: '#8A5BD4', api: '#CC4A8E',
  dataset: '#7A8BA0', multi: '#2F6BD6', unknown: '#8792A2',
}
const EDGE_DARK: Pal = {
  calls: '#7F97B4', imports: '#B49BFF', performs: '#7AA7FF', copies: '#9AA9FF', reads: '#4ED19A', writes: '#FFB547',
  exposes: '#F07AB8', contains: '#294566',
}
const EDGE_LIGHT: Pal = {
  calls: '#8E98A8', imports: '#8B6CE0', performs: '#5B82DB', copies: '#7784DE', reads: '#22A06B', writes: '#D08A12',
  exposes: '#D25C99', contains: '#D5DAE1',
}
const IMPACT_DARK = { up: '#FF6B5E', down: '#FFB547', origin: '#5FB4FF', hl: '#B49BFF', data: '#4ED19A' }
const IMPACT_LIGHT = { up: '#D33F31', down: '#C97F0A', origin: '#2F6BD6', hl: '#6C4BD3', data: '#1C9A67' }

/** Everything else the map needs: ground, labels, label halos and state label colours. */
const MAP_DARK = {
  ground: '#0E1D31', label: '#DCE5F0', strong: '#F5F8FC', halo: '#0E1D31', edgeLabel: '#EAF0F7', edgeLabelBg: '#13243B',
  nbr: '#9CD0FF', upText: '#FFD3CE', downText: '#FFE3B8', hlText: '#EDE7FF', selText: '#FFFFFF',
  frame: 'rgba(141,164,191,0.25)', view: 'rgba(95,180,255,0.9)', viewFill: 'rgba(95,180,255,0.08)',
  track: '#294566', notch: '#0D1A2B', heatOff: 'rgba(41,69,102,0.35)', heatOn: '95,180,255', heatEdge: '#fff',
  fillOpacity: 0.9, groupOpacity: 0.06, borderMix: 'lighten' as 'lighten' | 'darken',
}
const MAP_LIGHT: typeof MAP_DARK = {
  ground: '#F5F6F8', label: '#262C35', strong: '#0E1116', halo: '#F5F6F8', edgeLabel: '#262C35', edgeLabelBg: '#FFFFFF',
  nbr: '#6B97E5', upText: '#A8291D', downText: '#8A5200', hlText: '#45299A', selText: '#0E1116',
  frame: 'rgba(22,26,32,0.12)', view: 'rgba(47,107,214,0.9)', viewFill: 'rgba(47,107,214,0.035)',
  track: '#E2E5EA', notch: '#FFFFFF', heatOff: 'rgba(22,26,32,0.06)', heatOn: '47,107,214', heatEdge: '#0E1116',
  fillOpacity: 0.92, groupOpacity: 0.045, borderMix: 'darken',
}
/** Risk and health tones (gauges, CRUD letters, readiness). */
const TONE_DARK = { ok: '#4ED19A', warn: '#FFB547', high: '#FF8F5E', bad: '#FF6B5E', muted: '#8DA4BF' }
const TONE_LIGHT: typeof TONE_DARK = { ok: '#1C9A67', warn: '#C97F0A', high: '#DD6A2E', bad: '#D33F31', muted: '#7F8896' }

export const LANG_COLORS: Pal = { ...LANG_LIGHT }
export const EDGE_COLORS: Pal = { ...EDGE_LIGHT }
export const IMPACT = { ...IMPACT_LIGHT }
export const MAP = { ...MAP_LIGHT }
export const TONE = { ...TONE_LIGHT }

export function applyPalette(theme: 'light' | 'dark') {
  const d = theme === 'dark'
  Object.assign(LANG_COLORS, d ? LANG_DARK : LANG_LIGHT)
  Object.assign(EDGE_COLORS, d ? EDGE_DARK : EDGE_LIGHT)
  Object.assign(IMPACT, d ? IMPACT_DARK : IMPACT_LIGHT)
  Object.assign(MAP, d ? MAP_DARK : MAP_LIGHT)
  Object.assign(TONE, d ? TONE_DARK : TONE_LIGHT)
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

export const EDGE_LABELS: Record<string, string> = {
  calls: 'calls / runs',
  imports: 'imports',
  performs: 'PERFORM',
  copies: 'COPY',
  reads: 'reads data',
  writes: 'writes data',
  exposes: 'exposes API',
}

