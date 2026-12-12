export type NodeKind = 'system' | 'module' | 'file' | 'class' | 'function' | 'paragraph' | 'table' | 'api'
export type EdgeKind = 'contains' | 'calls' | 'imports' | 'performs' | 'copies' | 'reads' | 'writes' | 'exposes'
export type Level = 'system' | 'module' | 'class' | 'function'

export interface GNode {
  id: string
  label: string
  kind: NodeKind
  language: string
  file?: string | null
  line_start?: number | null
  line_end?: number | null
  parent?: string | null
  loc: number
  metrics: { fan_in: number; fan_out: number; complexity: number }
  flags: string[]
  tags: string[]
  signature?: string | null
  step_order?: number
}

export interface GEdge {
  source: string
  target: string
  kind: EdgeKind
  confidence: number
  weight: number
  line?: number | null
  /** SQL / dataset operations on a reads/writes edge: subset of "CRUD" */
  ops?: string
}

export interface Stats {
  name: string
  files: number
  nodes: number
  edges: number
  languages: Record<string, number>
  language_loc?: Record<string, number>
  loc: number
  unresolved_calls: number
  low_confidence_edges?: number
  analysis_ms: number
}

export interface GraphData {
  analysis_id: string
  stats: Stats
  nodes: GNode[]
  edges: GEdge[]
  files: string[]
  sources?: Record<string, string>
  extras?: Extras
}

// ------------------------------------------------------------ modernization views
export interface CrudEvidence { node_id: string; label: string; ops: string; file?: string | null; line?: number | null }
export interface CrudMatrix {
  programs: { id: string; label: string; language: string; kind: string; file?: string | null }[]
  tables: { id: string; label: string; kind: 'table' | 'dataset' }[]
  cells: { program: string; table: string; ops: string; evidence: CrudEvidence[] }[]
  per_table: { table: string; label: string; kind: 'table' | 'dataset'; creators: string[]; readers: string[]; updaters: string[]; deleters: string[]; writer_languages: string[]; flags: string[] }[]
}
export interface Rule {
  id: string
  node_id: string
  owner: string
  language: string
  category: string
  text: string
  code: string
  file?: string | null
  line: number
  line_end: number
  technical: boolean
  tables: string[]
  rows?: { when: string; then: string[] }[]
  rounding?: string | null
}
export interface RuleSet {
  rules: Rule[]
  duplicates: { rules: string[]; similarity: number; title: string; notes: string[] }[]
  constant_clashes: { value: string; languages: string[]; title: string; uses: { value: string; name: string; language: string; file: string; line: number; node_id: string }[] }[]
  summary: { total: number; business: number; by_category: Record<string, number> }
}
export interface ModUnit { id: string; label: string; language: string; kind: string; readiness: number; factors: { label: string; delta: number }[]; strategy: string; candidate?: string | null; citation?: Citation | null }
export interface ModCandidate {
  id: string
  name: string
  members: { id: string; label: string; language: string }[]
  tables: string[]
  table_ids: string[]
  apis: string[]
  batch_steps: string[]
  languages: string[]
  readiness: number
  contended_tables: { table: string; writers: string[] }[]
  wave: number
  depends_on: string[]
  note?: string
}
export interface ModernizePlan {
  candidates: ModCandidate[]
  units: ModUnit[]
  waves: { wave: number; candidates: string[]; names: string[]; rationale: string }[]
  seams: { kind: 'api' | 'batch' | 'data'; id: string; label: string; detail: string }[]
  summary: { units: number; candidates: number; waves: number; avg_readiness: number }
}
export interface Extras {
  crud?: CrudMatrix | null
  rules?: RuleSet | null
  modernize?: ModernizePlan | null
}

export interface ViewNode extends GNode {
  display_parent?: string | null
  context?: boolean
  compound?: boolean
}

export interface View {
  level: Level
  focus: string | null
  nodes: ViewNode[]
  edges: GEdge[]
}

export interface Citation {
  file: string
  line: number
  node_id: string
  label: string
}

export interface ImpactItem {
  id: string
  distance: number
}

export interface ChainStep {
  id: string
  label: string
  language: string
  kind: NodeKind
}

export interface SuggestedTest {
  name: string
  reason: string
  node_id: string
  kind: string
}

export interface ImpactResult {
  node: string
  label: string
  depth: number
  upstream: ImpactItem[]
  downstream: ImpactItem[]
  edges: { source: string; target: string; kind: string; direction: 'up' | 'down' }[]
  affected_files: string[]
  modules_affected: number
  tables_affected: string[]
  apis_affected: string[]
  languages_affected: string[]
  cross_language: ChainStep[][]
  cross_language_hops: number
  db_writes: number
  risk_score: number
  risk_level: string
  suggested_tests: SuggestedTest[]
  citation: Citation | null
}

export interface HotItem {
  id: string
  label: string
  language: string
  fan_in: number
  fan_out: number
  complexity: number
  loc: number
  citation: Citation | null
}

export interface Insights {
  cycles: { nodes: string[]; labels: string[]; languages: string[]; evidence: { source: string; target: string; kind: string; citation: Citation | null }[] }[]
  dead_code: { id: string; label: string; language: string; loc: number; citation: Citation | null }[]
  hotspots: { fan_in: HotItem[]; fan_out: HotItem[]; complexity: HotItem[] }
  coupling: { modules: { id: string; label: string; language: string }[]; matrix: number[][] }
  shared_tables: { id: string; label: string; writers: string[]; readers: string[]; writer_languages: string[]; reader_languages: string[]; multi_writer: boolean }[]
  languages: { language: string; files: number; loc: number }[]
  loc: number
  health: { score: number; grade: string; penalties: Record<string, number> }
  unresolved_calls: number
  dynamic_nodes: { id: string; label: string; flags: string[]; citation: Citation | null }[]
}

export interface Answer {
  intent: string
  entities: string[]
  answer_markdown: string
  citations: Citation[]
  highlighted_nodes: string[]
  source?: string
}

export interface SearchHit {
  id: string
  label: string
  display: string
  kind: NodeKind
  language: string
  file?: string | null
  line?: number | null
  score: number
}
