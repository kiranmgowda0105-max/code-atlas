import { useEffect, useRef, useState } from 'react'
import Editor, { type OnMount } from '@monaco-editor/react'
import { FileCode2, MousePointerClick, Copy, Check } from 'lucide-react'
import '../lib/monaco'
import { languageFor, monaco } from '../lib/monaco'
import type { Analysis } from '../lib/analysis'
import { getFile } from '../lib/analysis'
import { LangBadge } from './LangIcon'
import { useTheme } from '../lib/theme'

export interface CodeTarget {
  file: string
  start?: number | null
  end?: number | null
  nodeId?: string | null
  /** a single cited line to emphasise */
  line?: number | null
  nonce: number
}

export function CodePanel({ analysis, target, onLineSelect }: { analysis: Analysis; target: CodeTarget | null; onLineSelect: (file: string, line: number) => void }) {
  const [content, setContent] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [mounted, setMounted] = useState(0)
  const theme = useTheme()
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null)
  const decoRef = useRef<monaco.editor.IEditorDecorationsCollection | null>(null)
  const fileRef = useRef<string | null>(null)
  const cbRef = useRef(onLineSelect)
  cbRef.current = onLineSelect

  useEffect(() => {
    if (!target) return
    let alive = true
    if (fileRef.current !== target.file) {
      setContent(null)
      setError(null)
    }
    getFile(analysis, target.file)
      .then((c) => {
        if (!alive) return
        fileRef.current = target.file
        setContent(c)
      })
      .catch(() => alive && setError('Source for this file is not available (the server may have restarted).'))
    return () => {
      alive = false
    }
  }, [analysis, target?.file, target?.nonce])

  // decorate + reveal whenever the target or content changes
  useEffect(() => {
    const ed = editorRef.current
    if (!ed || !target || content === null) return
    const model = ed.getModel()
    if (!model) return
    const maxLine = model.getLineCount()
    const start = Math.min(Math.max(1, target.start ?? target.line ?? 1), maxLine)
    const end = Math.min(Math.max(start, target.end ?? start), maxLine)
    const decos: monaco.editor.IModelDeltaDecoration[] = []
    if (target.start) {
      decos.push({
        range: new monaco.Range(start, 1, end, 1),
        options: { isWholeLine: true, className: 'ca-line-highlight', linesDecorationsClassName: 'ca-line-glyph' },
      })
    }
    if (target.line) {
      const l = Math.min(target.line, maxLine)
      decos.push({ range: new monaco.Range(l, 1, l, 1), options: { isWholeLine: true, className: 'ca-line-target' } })
    }
    decoRef.current?.clear()
    decoRef.current = ed.createDecorationsCollection(decos)
    const focusLine = target.line ?? start
    requestAnimationFrame(() => {
      if (end - start < 30 && !target.line) ed.revealLinesInCenter(start, end, monaco.editor.ScrollType.Smooth)
      else ed.revealLineInCenter(focusLine, monaco.editor.ScrollType.Smooth)
    })
  }, [target, content, mounted])

  const onMount: OnMount = (ed) => {
    editorRef.current = ed
    ed.onDidChangeCursorSelection((e) => {
      if (e.source !== 'mouse' && e.source !== 'keyboard') return
      if (fileRef.current) cbRef.current(fileRef.current, e.selection.startLineNumber)
    })
    // trigger the decoration effect once mounted
    setMounted((m) => m + 1)
  }

  if (!target) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-cyan-400/10 ring-1 ring-cyan-400/25"><MousePointerClick className="h-5 w-5 text-cyan-300" /></div>
        <div className="text-sm font-medium text-slate-200">Click any node to open its code</div>
        <div className="max-w-[260px] text-xs text-slate-500">The editor scrolls to the exact lines. Click inside the code and the matching node lights up on the map.</div>
      </div>
    )
  }

  const node = target.nodeId ? analysis.graph.nodes.get(target.nodeId) : undefined
  const lang = languageFor(target.file)
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-rule/60 px-3 py-2">
        <FileCode2 className="h-3.5 w-3.5 shrink-0 text-slate-500" />
        <div className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-slate-300" title={target.file}>
          {target.file.split('/').slice(0, -1).join('/')}/<span className="text-white">{target.file.split('/').pop()}</span>
        </div>
        {node && <LangBadge language={node.language} kind={node.kind} />}
        {target.start && (
          <span className="chip font-mono text-[10px]">L{target.start}{target.end && target.end !== target.start ? `–${target.end}` : ''}</span>
        )}
        <button
          className="icon-btn h-7 w-7"
          title="Copy file"
          onClick={() => {
            if (content) navigator.clipboard?.writeText(content).then(() => {
              setCopied(true)
              setTimeout(() => setCopied(false), 1200)
            }).catch(() => undefined)
          }}
        >
          {copied ? <Check className="h-3.5 w-3.5 text-lang-sql" /> : <Copy className="h-3.5 w-3.5" />}
        </button>
      </div>
      {node && (
        <div className="flex items-center gap-2 border-b border-rule/60 bg-ink-850 px-3 py-1.5 text-[11px] text-slate-400">
          <span className="truncate font-mono text-cyan-200">{node.signature ?? analysis.graph.displayName(node.id)}</span>
          <span className="ml-auto flex shrink-0 gap-3"><span>{node.metrics.fan_in} callers</span><span>{node.metrics.fan_out} calls</span><span>complexity {node.metrics.complexity}</span></span>
        </div>
      )}
      <div className="relative min-h-0 flex-1">
        {error ? (
          <div className="flex h-full items-center justify-center p-6 text-center text-sm text-slate-400">{error}</div>
        ) : content === null ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 14 }).map((_, i) => (
              <div key={i} className="skeleton h-3" style={{ width: `${35 + ((i * 37) % 55)}%` }} />
            ))}
          </div>
        ) : (
          <Editor
            value={content}
            language={lang}
            path={`${analysis.graph.id}/${target.file}`}
            theme={theme === 'dark' ? 'codeatlas' : 'codeatlas-light'}
            onMount={onMount}
            loading={<div className="p-4 text-xs text-slate-500">Loading editor…</div>}
            options={{
              readOnly: true,
              domReadOnly: true,
              fontFamily: 'JetBrains Mono, ui-monospace, monospace',
              fontSize: 12.5,
              lineHeight: 19,
              minimap: { enabled: true, scale: 1, renderCharacters: false },
              scrollBeyondLastLine: false,
              renderLineHighlight: 'none',
              automaticLayout: true,
              glyphMargin: false,
              folding: true,
              smoothScrolling: true,
              padding: { top: 10, bottom: 10 },
              contextmenu: false,
              scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8 },
              guides: { indentation: true },
            }}
          />
        )}
      </div>
    </div>
  )
}
