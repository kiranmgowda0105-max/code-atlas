import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Bot, Eraser, Sparkles, Square, User2, Network, ShieldCheck } from 'lucide-react'
import clsx from 'clsx'
import { motion } from 'framer-motion'
import type { Analysis } from '../lib/analysis'
import { ask } from '../lib/analysis'
import type { Citation } from '../lib/types'
import { llmProvider, useBackendStatus } from '../lib/api'
import { Markdown } from './Markdown'

export const SUGGESTED = [
  'What breaks if I change calcInterest()?',
  'Explain the nightly interest batch flow',
  'Which code writes to the LOANS table?',
  'Where are the circular dependencies?',
  'Summarize this system for a new developer',
]

interface Msg {
  role: 'user' | 'assistant'
  text: string
  citations?: Citation[]
  highlighted?: string[]
  source?: string
  streaming?: boolean
}

export function CopilotPanel({ analysis, focusNode, pending, onPendingConsumed, onCite, onHighlight }: {
  analysis: Analysis
  focusNode: string | null
  pending: string | null
  onPendingConsumed: () => void
  onCite: (c: Citation) => void
  onHighlight: (ids: string[]) => void
}) {
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const status = useBackendStatus()
  const g = analysis.graph

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [msgs])

  useEffect(() => {
    if (pending && !busy) {
      onPendingConsumed()
      send(pending)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending])

  async function send(q: string) {
    const question = q.trim()
    if (!question || busy) return
    setInput('')
    setBusy(true)
    const ctrl = new AbortController()
    abortRef.current = ctrl
    setMsgs((m) => [...m, { role: 'user', text: question }, { role: 'assistant', text: '', streaming: true }])
    const patch = (fn: (m: Msg) => Msg) => setMsgs((ms) => ms.map((m, i) => (i === ms.length - 1 ? fn(m) : m)))
    let highlighted: string[] = []
    try {
      const source = await ask(
        analysis,
        question,
        focusNode,
        (t) => patch((m) => ({ ...m, text: m.text + t })),
        (meta) => {
          highlighted = meta.highlighted
          patch((m) => ({ ...m, citations: meta.citations, highlighted: meta.highlighted, source: meta.source }))
        },
        ctrl.signal,
      )
      patch((m) => ({ ...m, streaming: false, source }))
      if (highlighted.length) onHighlight(highlighted)
    } catch {
      patch((m) => ({ ...m, streaming: false, text: m.text || '_The answer was interrupted._' }))
    } finally {
      setBusy(false)
      abortRef.current = null
    }
  }

  const resolveCite = (label: string, citations?: Citation[]) => {
    const c = citations?.find((x) => x.label === label)
    if (c) return onCite(c)
    const [file, line] = [label.slice(0, label.lastIndexOf(':')), Number(label.slice(label.lastIndexOf(':') + 1))]
    const path = g.data.files.find((f) => f.endsWith('/' + file) || f === file)
    if (!path) return
    const nodeId = g.nodeAtLine(path, line) ?? g.fileNode(path) ?? ''
    onCite({ file: path, line, node_id: nodeId, label })
  }

  const provider = llmProvider()
  const sourceLabel = status === 'live' && provider !== 'none' ? `LLM: ${provider} · grounded` : 'graph-grounded'

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-white/[0.06] px-3 py-2">
        <div className="flex h-6 w-6 items-center justify-center rounded-md bg-gradient-to-br from-cyan-400/30 to-violet-500/30"><Sparkles className="h-3.5 w-3.5 text-cyan-200" /></div>
        <div className="text-sm font-medium text-white">Copilot</div>
        <span className="chip border-emerald-400/25 text-emerald-300" title="Answers are generated only from facts in the code graph; every claim cites file:line."><ShieldCheck className="h-3 w-3" />{sourceLabel}</span>
        <div className="flex-1" />
        {msgs.length > 0 && (
          <button className="icon-btn h-7 w-7" title="Clear conversation" onClick={() => { setMsgs([]); onHighlight([]) }}><Eraser className="h-3.5 w-3.5" /></button>
        )}
      </div>

      <div ref={listRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 py-4">
        {msgs.length === 0 && (
          <div className="pt-4">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-400/20 to-violet-500/20 ring-1 ring-cyan-400/30"><Bot className="h-5 w-5 text-cyan-200" /></div>
            <div className="mt-3 text-center text-sm font-medium text-slate-100">Ask anything about {g.name}</div>
            <div className="mx-auto mt-1 max-w-[290px] text-center text-xs text-slate-500">Answers come from the code graph, never from guesses. Every claim links to the exact file and line.</div>
            <div className="mt-5 space-y-1.5">
              {SUGGESTED.map((s) => (
                <button key={s} onClick={() => send(s)} className="group flex w-full items-center gap-2 rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-left text-[12.5px] text-slate-300 transition hover:border-cyan-400/30 hover:bg-cyan-400/[0.05] hover:text-white">
                  <Sparkles className="h-3 w-3 text-violet-300 opacity-60 group-hover:opacity-100" />{s}
                </button>
              ))}
            </div>
          </div>
        )}
        {msgs.map((m, i) => (
          <motion.div key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={clsx('flex gap-2.5', m.role === 'user' && 'justify-end')}>
            {m.role === 'assistant' && <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-violet-500/15 ring-1 ring-violet-400/25"><Bot className="h-3.5 w-3.5 text-violet-200" /></div>}
            <div className={clsx('min-w-0', m.role === 'user' ? 'max-w-[85%] rounded-xl rounded-tr-sm bg-cyan-400/10 px-3 py-2 text-[13px] text-cyan-50 ring-1 ring-cyan-400/20' : 'flex-1')}>
              {m.role === 'user' ? m.text : (
                <>
                  {m.text ? <Markdown text={m.text} onCite={(l) => resolveCite(l, m.citations)} /> : (
                    <div className="space-y-2 py-1"><div className="skeleton h-3 w-3/4" /><div className="skeleton h-3 w-1/2" /><div className="skeleton h-3 w-2/3" /></div>
                  )}
                  {m.streaming && m.text && <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-cyan-300 align-middle" />}
                  {!m.streaming && m.text && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[10.5px] text-slate-500">
                      {m.citations && <span>{m.citations.length} citations</span>}
                      {m.highlighted && m.highlighted.length > 0 && (
                        <button className="inline-flex items-center gap-1 text-violet-300 hover:text-violet-200" onClick={() => onHighlight(m.highlighted!)}>
                          <Network className="h-3 w-3" /> show {m.highlighted.length} nodes on map
                        </button>
                      )}
                      {m.source && <span className="ml-auto">{m.source}</span>}
                    </div>
                  )}
                </>
              )}
            </div>
            {m.role === 'user' && <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white/[0.06]"><User2 className="h-3.5 w-3.5 text-slate-300" /></div>}
          </motion.div>
        ))}
        {msgs.length > 0 && !busy && (
          <div className="flex flex-wrap gap-1.5 pl-8">
            {SUGGESTED.filter((s) => !msgs.some((m) => m.text === s)).slice(0, 3).map((s) => (
              <button key={s} onClick={() => send(s)} className="chip hover:border-cyan-400/40 hover:text-white">{s}</button>
            ))}
          </div>
        )}
      </div>

      <form className="border-t border-white/[0.06] p-3" onSubmit={(e) => { e.preventDefault(); send(input) }}>
        <div className="flex items-end gap-2 rounded-xl border border-white/10 bg-ink-950/70 p-1.5 focus-within:border-cyan-400/40 focus-within:ring-2 focus-within:ring-cyan-400/15">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input) } }}
            rows={1}
            placeholder={focusNode ? `Ask about ${g.displayName(focusNode)}…` : 'Ask about the code…'}
            className="max-h-28 min-h-[32px] flex-1 resize-none bg-transparent px-2 py-1.5 text-[13px] text-white placeholder:text-slate-500 focus:outline-none"
            aria-label="Ask the copilot"
          />
          {busy ? (
            <button type="button" className="icon-btn bg-white/10" onClick={() => abortRef.current?.abort()} aria-label="Stop"><Square className="h-3.5 w-3.5" /></button>
          ) : (
            <button type="submit" disabled={!input.trim()} className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400 to-violet-500 text-ink-950 transition disabled:opacity-30" aria-label="Send"><ArrowUp className="h-4 w-4" /></button>
          )}
        </div>
      </form>
    </div>
  )
}
