// Analysis registry + service layer: prefer the live backend, fall back to the
// in-browser engine (same algorithms) on any failure.
import { api, askStream, isLive, type AskHandlers } from './api'
import { CodeGraph } from './engine/graph'
import { impact as localImpact } from './engine/impact'
import { insights as localInsights } from './engine/insights'
import { answer as localAnswer } from './engine/copilot'
import type { Answer, Citation, GraphData, ImpactResult, Insights } from './types'

export const SAMPLE_ID = 'sample-unibank'

export interface Analysis {
  graph: CodeGraph
  /** analysis also exists on the backend (so impact/ask/file can use it) */
  remote: boolean
}

const registry = new Map<string, Analysis>()
const fileCache = new Map<string, string>()

export function register(data: GraphData, remote: boolean): Analysis {
  const a = { graph: new CodeGraph(data), remote }
  registry.set(data.analysis_id, a)
  if (data.analysis_id !== SAMPLE_ID) {
    try {
      sessionStorage.setItem(`codeatlas:${data.analysis_id}`, JSON.stringify(data))
    } catch {
      /* quota: fine, keep in memory only */
    }
  }
  return a
}

let samplePromise: Promise<GraphData> | null = null
export function loadSampleData(): Promise<GraphData> {
  samplePromise ??= import('../data/sample-graph.json').then((m) => (m.default ?? m) as unknown as GraphData)
  return samplePromise
}

export async function getAnalysis(id: string): Promise<Analysis | null> {
  const hit = registry.get(id)
  if (hit) return hit
  if (id === SAMPLE_ID) return register(await loadSampleData(), true)
  try {
    const raw = sessionStorage.getItem(`codeatlas:${id}`)
    if (raw) return register(JSON.parse(raw) as GraphData, true)
  } catch {
    /* ignore */
  }
  if (isLive()) {
    try {
      return register(await api.graph(id), true)
    } catch {
      return null
    }
  }
  return null
}

export async function getImpact(a: Analysis, node: string, depth = 5): Promise<ImpactResult> {
  if (a.remote && isLive()) {
    try {
      return await api.impact(a.graph.id, node, depth)
    } catch {
      /* fall through */
    }
  }
  return localImpact(a.graph, node, depth)
}

export async function getInsights(a: Analysis): Promise<Insights> {
  if (a.remote && isLive()) {
    try {
      return await api.insights(a.graph.id)
    } catch {
      /* fall through */
    }
  }
  return localInsights(a.graph)
}

export async function getFile(a: Analysis, path: string): Promise<string> {
  const local = a.graph.data.sources?.[path]
  if (local !== undefined) return local
  const key = `${a.graph.id}::${path}`
  const cached = fileCache.get(key)
  if (cached !== undefined) return cached
  const r = await api.file(a.graph.id, path)
  fileCache.set(key, r.content)
  return r.content
}

export interface AskResult {
  citations: Citation[]
  highlighted: string[]
  source: string
}

/** Streams an answer; uses the backend (and its LLM, if configured) when live, else the local engine. */
export async function ask(a: Analysis, question: string, focus: string | null, onToken: (t: string) => void, onMeta: (r: AskResult) => void, signal?: AbortSignal): Promise<string> {
  if (a.remote && isLive()) {
    let streamed = false
    try {
      const handlers: AskHandlers = {
        onMeta: (m) => onMeta({ citations: m.citations, highlighted: m.highlighted_nodes, source: m.source }),
        onToken: (t) => {
          streamed = true
          onToken(t)
        },
      }
      return await askStream(a.graph.id, question, focus, handlers, signal)
    } catch (e) {
      if (streamed || (e as Error).name === 'AbortError') throw e
    }
  }
  const res: Answer = localAnswer(a.graph, question, focus)
  onMeta({ citations: res.citations, highlighted: res.highlighted_nodes, source: res.source ?? 'graph (offline)' })
  const parts = res.answer_markdown.match(/\S+\s*/g) ?? []
  for (let i = 0; i < parts.length; i += 3) {
    if (signal?.aborted) break
    onToken(parts.slice(i, i + 3).join(''))
    await new Promise((r) => setTimeout(r, 12))
  }
  return res.source ?? 'graph (offline)'
}
