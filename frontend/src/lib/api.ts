// Backend client with health tracking. Every call has a timeout; callers fall back
// to the client-side engine so the UI never shows a blank or broken screen.
import { useSyncExternalStore } from 'react'
import type { Answer, Citation, GraphData, ImpactResult, Insights } from './types'

export const API_URL: string = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').replace(/\/$/, '')

export type BackendStatus = 'checking' | 'waking' | 'live' | 'offline'

let status: BackendStatus = API_URL ? 'checking' : 'offline'
let llm = 'none'
const listeners = new Set<() => void>()
function setStatus(s: BackendStatus) {
  if (s === status) return
  status = s
  listeners.forEach((l) => l())
}
export const getStatus = () => status
export const isLive = () => status === 'live'
export const llmProvider = () => llm

export function useBackendStatus(): BackendStatus {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => status,
  )
}

async function withTimeout<T>(p: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), ms)
  try {
    return await p(ctrl.signal)
  } finally {
    clearTimeout(t)
  }
}

async function ping(ms: number): Promise<boolean> {
  try {
    const r = await withTimeout((signal) => fetch(`${API_URL}/health`, { signal }), ms)
    if (!r.ok) return false
    const j = await r.json()
    llm = j.llm ?? 'none'
    return j.status === 'ok'
  } catch {
    return false
  }
}

let started = false
/** Ping /health on load; Render's free tier sleeps, so keep trying for ~90s while showing "waking". */
export function startHealthCheck() {
  if (started || !API_URL) return
  started = true
  ;(async () => {
    if (await ping(3500)) return setStatus('live')
    setStatus('waking')
    const deadline = Date.now() + 90_000
    while (Date.now() < deadline) {
      if (await ping(9000)) return setStatus('live')
      await new Promise((r) => setTimeout(r, 2500))
    }
    setStatus('offline')
    // keep a slow background probe in case it comes up later
    const slow = setInterval(async () => {
      if (await ping(8000)) {
        setStatus('live')
        clearInterval(slow)
      }
    }, 30_000)
  })()
}

/** Wait (bounded) for the backend to finish waking up. */
export async function waitForBackend(maxMs = 75_000): Promise<boolean> {
  if (!API_URL) return false
  const end = Date.now() + maxMs
  while (Date.now() < end) {
    if (status === 'live') return true
    if (status === 'offline') return ping(8000).then((ok) => (ok && setStatus('live'), ok))
    await new Promise((r) => setTimeout(r, 500))
  }
  return status === 'live'
}

export class ApiError extends Error {
  constructor(message: string, public status?: number) {
    super(message)
  }
}

async function request<T>(path: string, init: RequestInit = {}, ms = 15_000): Promise<T> {
  if (!API_URL) throw new ApiError('Backend not configured')
  let r: Response
  try {
    r = await withTimeout((signal) => fetch(`${API_URL}${path}`, { ...init, signal }), ms)
  } catch (e) {
    throw new ApiError((e as Error).name === 'AbortError' ? 'The server took too long to respond' : 'Could not reach the CodeAtlas server')
  }
  if (!r.ok) {
    let msg = `Request failed (${r.status})`
    try {
      const j = await r.json()
      if (j.detail) msg = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail)
    } catch {
      /* ignore */
    }
    throw new ApiError(msg, r.status)
  }
  return r.json() as Promise<T>
}

const enc = encodeURIComponent

export const api = {
  analyzeZip: (file: File) => {
    const fd = new FormData()
    fd.append('file', file)
    return request<GraphData>('/api/analyze', { method: 'POST', body: fd }, 120_000)
  },
  analyzeGithub: (url: string) =>
    request<GraphData>('/api/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ github_url: url }) }, 120_000),
  graph: (id: string) => request<GraphData>(`/api/graph/${enc(id)}`, {}, 20_000),
  impact: (id: string, node: string, depth = 5) => request<ImpactResult>(`/api/impact/${enc(id)}?node=${enc(node)}&depth=${depth}`, {}, 8000),
  insights: (id: string) => request<Insights>(`/api/insights/${enc(id)}`, {}, 8000),
  file: (id: string, path: string) => request<{ path: string; content: string }>(`/api/file/${enc(id)}?path=${enc(path)}`, {}, 8000),
  exportReport: (id: string, format: string) => request<{ filename: string; content: string; mime: string }>(`/api/export/${enc(id)}?format=${format}`, {}, 10_000),
}

export interface AskHandlers {
  onMeta?: (meta: { citations: Citation[]; highlighted_nodes: string[]; intent: string; source: string }) => void
  onToken: (t: string) => void
}

/** Streams an answer over SSE. Resolves with the source label, rejects on failure. */
export async function askStream(id: string, question: string, focus: string | null, h: AskHandlers, signal?: AbortSignal): Promise<string> {
  const r = await fetch(`${API_URL}/api/ask/${enc(id)}?stream=true`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify({ question, focus_node: focus }),
    signal,
  })
  if (!r.ok || !r.body) throw new ApiError(`ask failed (${r.status})`, r.status)
  const reader = r.body.getReader()
  const dec = new TextDecoder()
  let buf = ''
  let source = 'graph'
  let gotToken = false
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    let idx: number
    while ((idx = buf.indexOf('\n\n')) !== -1) {
      const raw = buf.slice(0, idx)
      buf = buf.slice(idx + 2)
      const ev = /^event: (.*)$/m.exec(raw)?.[1]
      const data = /^data: (.*)$/m.exec(raw)?.[1]
      if (!ev || data === undefined) continue
      const j = JSON.parse(data)
      if (ev === 'meta') {
        source = j.source
        h.onMeta?.(j)
      } else if (ev === 'token') {
        gotToken = true
        h.onToken(j.t)
      } else if (ev === 'done') source = j.source ?? source
    }
  }
  if (!gotToken) throw new ApiError('empty answer')
  return source
}

export type { Answer }
