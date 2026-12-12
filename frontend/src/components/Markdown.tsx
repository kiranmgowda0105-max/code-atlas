import { memo } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { FileCode2 } from 'lucide-react'

const CITE_RE = /\[([A-Za-z0-9_.\-]+\.[A-Za-z0-9]+):(\d+)\]/g

/** Renders copilot markdown; [File.ext:42] citations become clickable chips. */
export const Markdown = memo(function Markdown({ text, onCite }: { text: string; onCite: (label: string) => void }) {
  const prepared = text.replace(CITE_RE, (_m, f, l) => `[${f}:${l}](#cite:${encodeURIComponent(`${f}:${l}`)})`)
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => {
            if (href?.startsWith('#cite:')) {
              const label = decodeURIComponent(href.slice(6))
              return (
                <button
                  onClick={() => onCite(label)}
                  className="mx-0.5 inline-flex translate-y-[-1px] items-center gap-1 rounded-md border border-cyan-400/25 bg-cyan-400/[0.08] px-1.5 py-px align-baseline font-mono text-[10.5px] text-cyan-200 transition hover:border-cyan-300/60 hover:bg-cyan-400/20 hover:text-white"
                  title={`Open ${label}`}
                >
                  <FileCode2 className="h-2.5 w-2.5" />
                  {children}
                </button>
              )
            }
            return (
              <a href={href} target="_blank" rel="noreferrer" className="text-cyan-300 underline-offset-2 hover:underline">
                {children}
              </a>
            )
          },
        }}
      >
        {prepared}
      </ReactMarkdown>
    </div>
  )
})
