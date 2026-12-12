import { useRef, useState, type DragEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  ArrowRight, Boxes, Bot, Database, FileArchive, GitBranch, Github, Layers, Network, Radar, Share2, Sparkles,
  UploadCloud, Zap, FileCode2, Cpu, Workflow, MonitorSmartphone,
} from 'lucide-react'
import { AnimatedGraphBg } from '../components/AnimatedGraphBg'
import { AnalyzeOverlay, type Step } from '../components/AnalyzeOverlay'
import { BackendPill } from '../components/BackendPill'
import { Logo } from '../components/Logo'
import { useToast } from '../components/Toasts'
import { API_URL, api, getStatus, waitForBackend } from '../lib/api'
import { SAMPLE_ID, loadSampleData, register } from '../lib/analysis'
import { langName } from '../lib/colors'
import type { GraphData } from '../lib/types'

const REPO_URL = 'https://github.com/kiranmgowda0105-max/code-atlas'
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export default function Landing() {
  const nav = useNavigate()
  const { toast } = useToast()
  const [overlay, setOverlay] = useState<{ title: string; steps: Step[] } | null>(null)
  const [url, setUrl] = useState('')
  const [drag, setDrag] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const cancelled = useRef(false)

  const setSteps = (fn: (s: Step[]) => Step[]) => setOverlay((o) => (o ? { ...o, steps: fn(o.steps) } : o))
  const mark = (i: number, status: Step['status'], detail?: string, label?: string) =>
    setSteps((s) => s.map((x, j) => (j === i ? { ...x, status, detail: detail ?? x.detail, label: label ?? x.label } : x)))

  const baseSteps = (remote: boolean): Step[] => [
    ...(remote ? [{ label: 'Connecting to the analysis engine', status: 'pending' as const }] : []),
    { label: 'Detecting languages…', status: 'pending' },
    { label: 'Parsing source files…', status: 'pending' },
    { label: 'Building unified code graph…', status: 'pending' },
    { label: 'Running analysis: cycles, dead code, impact index…', status: 'pending' },
    { label: 'Rendering the atlas', status: 'pending' },
  ]

  async function revealSteps(data: GraphData, offset: number, fast: boolean) {
    const s = data.stats
    const langs = Object.keys(s.languages).map(langName).join(' · ')
    const d = fast ? 120 : 420
    mark(offset, 'active')
    await sleep(d)
    mark(offset, 'done', langs, `Detected ${Object.keys(s.languages).length} languages`)
    mark(offset + 1, 'active', `${s.files} files · ${s.loc.toLocaleString()} lines`, `Parsing ${s.files} files…`)
    await sleep(d * 1.3)
    mark(offset + 1, 'done', `${s.files} files · ${s.loc.toLocaleString()} lines`, `Parsed ${s.files} files`)
    mark(offset + 2, 'active', undefined, `Building graph: ${s.nodes} nodes, ${s.edges} edges…`)
    await sleep(d * 1.2)
    mark(offset + 2, 'done', `${s.unresolved_calls} dynamic calls flagged · ${s.low_confidence_edges ?? 0} heuristic links`, `Built graph: ${s.nodes} nodes, ${s.edges} edges`)
    mark(offset + 3, 'active')
    await sleep(d)
    mark(offset + 3, 'done', `completed in ${s.analysis_ms} ms on the server`)
    mark(offset + 4, 'active')
    await sleep(d * 0.6)
    mark(offset + 4, 'done')
  }

  async function runSample() {
    cancelled.current = false
    setOverlay({ title: 'UniBank Core (Java + COBOL + Python + SQL)', steps: baseSteps(false) })
    try {
      const data = await loadSampleData()
      register(data, true)
      await revealSteps(data, 0, false)
      if (!cancelled.current) nav(`/atlas/${SAMPLE_ID}`)
    } catch {
      toast('error', 'Could not load the sample', 'Please refresh the page and try again.')
      setOverlay(null)
    }
  }

  async function runRemote(title: string, call: () => Promise<GraphData>) {
    if (!API_URL) {
      toast('info', 'Live analysis needs the backend', 'This deployment runs in offline demo mode. Opening the bundled UniBank Core sample instead.')
      return runSample()
    }
    cancelled.current = false
    setOverlay({ title, steps: baseSteps(true) })
    mark(0, 'active', getStatus() === 'live' ? 'connected' : 'free-tier server is waking up (up to ~60s)…')
    const ok = await waitForBackend()
    if (cancelled.current) return
    if (!ok) {
      mark(0, 'error', 'backend unreachable')
      toast('error', 'The analysis server is offline', 'Try again in a minute, or explore the built-in UniBank Core sample.')
      await sleep(1200)
      setOverlay(null)
      return
    }
    mark(0, 'done', 'connected')
    mark(1, 'active', 'uploading & extracting…')
    try {
      const data = await call()
      if (cancelled.current) return
      register(data, true)
      await revealSteps(data, 1, true)
      if (!cancelled.current) nav(`/atlas/${data.analysis_id}`)
    } catch (e) {
      mark(1, 'error', (e as Error).message)
      toast('error', 'Analysis failed', (e as Error).message)
      await sleep(1400)
      setOverlay(null)
    }
  }

  const onZip = (f: File | undefined | null) => {
    if (!f) return
    if (!/\.zip$/i.test(f.name)) return toast('error', 'Please choose a .zip archive')
    if (f.size > 20 * 1024 * 1024) return toast('error', 'Archive too large', 'The prototype accepts ZIPs up to 20 MB.')
    runRemote(f.name.replace(/\.zip$/i, ''), () => api.analyzeZip(f))
  }
  const onGithub = () => {
    const u = url.trim()
    if (!/^(https?:\/\/)?(www\.)?github\.com\/[\w.-]+\/[\w.-]+/.test(u)) return toast('error', 'Paste a public GitHub repository URL', 'e.g. https://github.com/owner/repo')
    runRemote(u.replace(/^(https?:\/\/)?(www\.)?github\.com\//, ''), () => api.analyzeGithub(u))
  }
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDrag(false)
    onZip(e.dataTransfer.files?.[0])
  }

  return (
    <div className="min-h-screen bg-ink-950 text-slate-200">
      {/* NAV */}
      <header className="fixed inset-x-0 top-0 z-40 border-b border-white/[0.06] bg-ink-950/70 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-6">
          <Logo withText />
          <nav className="hidden items-center gap-1 text-sm md:flex">
            <a href="#features" className="btn-ghost">Features</a>
            <a href="#how" className="btn-ghost">How it works</a>
            <a href="#team" className="btn-ghost">Team</a>
            <a href={REPO_URL} target="_blank" rel="noreferrer" className="btn-ghost"><Github className="h-4 w-4" /> GitHub</a>
          </nav>
          <div className="flex items-center gap-3">
            <BackendPill />
            <button className="btn-primary hidden sm:inline-flex" onClick={runSample}>Launch demo <ArrowRight className="h-4 w-4" /></button>
          </div>
        </div>
      </header>

      {/* HERO */}
      <section className="relative overflow-hidden pt-14">
        <div className="absolute inset-0">
          <AnimatedGraphBg />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(34,211,238,0.12),transparent_55%),radial-gradient(ellipse_at_bottom_right,rgba(139,92,246,0.14),transparent_50%)]" />
          <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-b from-transparent to-ink-950" />
        </div>
        <div className="relative mx-auto max-w-7xl px-6 pb-20 pt-20 md:pt-28">
          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }} className="mx-auto max-w-4xl text-center">
            <div className="mx-auto inline-flex items-center gap-2 rounded-full border border-cyan-400/20 bg-cyan-400/[0.06] px-3 py-1 text-xs font-medium text-cyan-200">
              <Sparkles className="h-3.5 w-3.5" /> CODERED&apos;26 · Track 5 (Unisys) · PS02 Interactive Code Visualization
            </div>
            <h1 className="mt-6 text-4xl font-semibold leading-[1.08] tracking-tight text-white md:text-6xl">
              Turn any codebase into an <span className="gradient-text">interactive, AI-explained</span> application map.
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-base text-slate-400 md:text-lg">
              Java, COBOL, Python and SQL in <span className="text-slate-200">one graph</span>. Zoom from system to function, see what breaks before you change it, and ask an AI that cites every answer to the exact file and line.
            </p>
          </motion.div>

          {/* three options */}
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.15 }} className="mx-auto mt-12 grid max-w-5xl gap-4 md:grid-cols-3">
            <button onClick={runSample} className="group glass relative overflow-hidden rounded-2xl p-5 text-left transition hover:-translate-y-0.5 hover:border-cyan-400/40 hover:shadow-glow">
              <div className="absolute -right-10 -top-10 h-32 w-32 rounded-full bg-cyan-400/10 blur-2xl transition group-hover:bg-cyan-400/20" />
              <div className="flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400/20 to-violet-500/20 ring-1 ring-cyan-400/30"><Zap className="h-5 w-5 text-cyan-300" /></div>
                <span className="chip border-emerald-400/30 text-emerald-300">Recommended</span>
              </div>
              <div className="mt-4 font-semibold text-white">Load sample: UniBank Core</div>
              <div className="mt-1 text-sm text-slate-400">Java + COBOL + Python + SQL banking system, 30 files. Works instantly, even offline.</div>
              <div className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-cyan-300">Open the atlas <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" /></div>
            </button>

            <div
              onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
              onDragLeave={() => setDrag(false)}
              onDrop={onDrop}
              onClick={() => fileRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && fileRef.current?.click()}
              className={`group glass relative cursor-pointer overflow-hidden rounded-2xl p-5 text-left transition hover:-translate-y-0.5 hover:border-violet-400/40 hover:shadow-violet ${drag ? 'border-violet-400/60 shadow-violet' : ''}`}
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/15 ring-1 ring-violet-400/30"><UploadCloud className="h-5 w-5 text-violet-300" /></div>
              <div className="mt-4 font-semibold text-white">Upload ZIP</div>
              <div className="mt-1 text-sm text-slate-400">Drop a repository archive here (≤ 20 MB, up to 2,000 files).</div>
              <div className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-violet-300"><FileArchive className="h-4 w-4" /> Choose file</div>
              <input ref={fileRef} type="file" accept=".zip" className="hidden" onChange={(e) => onZip(e.target.files?.[0])} />
            </div>

            <div className="glass relative overflow-hidden rounded-2xl p-5 text-left transition hover:border-white/15">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.06] ring-1 ring-white/15"><GitBranch className="h-5 w-5 text-slate-200" /></div>
              <div className="mt-4 font-semibold text-white">Paste GitHub URL</div>
              <div className="mt-1 text-sm text-slate-400">Any public repository; we fetch the archive server-side.</div>
              <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); onGithub() }}>
                <input className="input h-9 text-xs" placeholder="https://github.com/owner/repo" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="GitHub repository URL" />
                <button className="btn-outline h-9 px-3" type="submit" aria-label="Analyze repository"><ArrowRight className="h-4 w-4" /></button>
              </form>
            </div>
          </motion.div>

          <div className="mx-auto mt-10 flex max-w-3xl flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-slate-500">
            {[['#f89820', 'Java / Spring'], ['#3b82f6', 'COBOL + DB2'], ['#facc15', 'Python'], ['#22c55e', 'SQL schemas'], ['#ec4899', 'REST APIs']].map(([c, l]) => (
              <span key={l} className="inline-flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: c }} />{l}</span>
            ))}
          </div>
        </div>
      </section>

      {/* STATS */}
      <section className="relative border-y border-white/[0.06] bg-ink-900/40">
        <div className="mx-auto grid max-w-7xl gap-px md:grid-cols-3">
          <Stat value="~58%" label="of developer time is spent understanding code, not writing it" source="Xia et al., IEEE TSE 2018" />
          <Stat value="800B+" label="lines of COBOL still run in production, mostly undocumented" source="Industry estimates" />
          <Stat value="$22.7B → $51.5B" label="application modernization market by 2031" source="Market research forecasts" />
        </div>
      </section>

      {/* FEATURES */}
      <section id="features" className="mx-auto max-w-7xl px-6 py-24">
        <SectionHead kicker="Features" title="Everything you need to understand a system in minutes" sub="Built for legacy modernization: from mainframe COBOL to Spring microservices, in a single navigable map." />
        <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <Feature icon={<Network />} title="One graph, many languages" text="Java, COBOL, Python and SQL parsed into a single graph. Shared DB tables connect a Java service to the COBOL batch that reads the same rows." color="#22d3ee" />
          <Feature icon={<Layers />} title="Semantic zoom" text="System → module → class → function. Double-click to drill down with animated transitions and breadcrumbs, like a map for code." color="#8b5cf6" />
          <Feature icon={<Radar />} title="Change impact analysis" text="Pick any node: upstream dependents pulse red, downstream dependencies amber. Get a risk score, affected files and the tests to run." color="#f43f5e" />
          <Feature icon={<Bot />} title="Graph-grounded AI copilot" text="Ask in plain English. Answers are built from graph facts and cite every claim as [file:line]. Click a citation to open the code." color="#22c55e" />
          <Feature icon={<Boxes />} title="Architecture insights" text="Circular dependencies, dead code, hotspots, module coupling heatmap, shared mutable tables and an overall health score." color="#f59e0b" />
          <Feature icon={<Share2 />} title="Export & share" text="PNG, SVG, JSON, Mermaid diagrams and a Markdown architecture report, ready for your wiki or modernization proposal." color="#ec4899" />
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section id="how" className="relative border-t border-white/[0.06] bg-gradient-to-b from-ink-900/50 to-ink-950 py-24">
        <div className="mx-auto max-w-7xl px-6">
          <SectionHead kicker="How it works" title="From raw source to an explorable atlas" sub="A pluggable pipeline. Every edge carries a confidence score; heuristic links are marked, never hidden." />
          <div className="relative mt-14 grid gap-4 md:grid-cols-5">
            <div className="absolute left-0 right-0 top-9 hidden h-px md:block">
              <svg className="h-px w-full" preserveAspectRatio="none"><line x1="0" y1="0.5" x2="100%" y2="0.5" stroke="url(#lg)" strokeWidth="1" strokeDasharray="6 6" className="animate-dash" /><defs><linearGradient id="lg"><stop stopColor="#22d3ee" /><stop offset="1" stopColor="#8b5cf6" /></linearGradient></defs></svg>
            </div>
            {[
              { i: <FileCode2 />, t: 'Source', d: 'ZIP, GitHub URL or the built-in sample. Language detected per file.' },
              { i: <Cpu />, t: 'Parsers', d: 'Python ast, Java brace-matching, COBOL PERFORM/CALL/COPY/EXEC SQL, SQL DDL.' },
              { i: <Database />, t: 'Unified Code Graph', d: 'Nodes for modules, classes, functions, paragraphs, tables and APIs, linked across languages.' },
              { i: <Workflow />, t: 'Analysis Engine', d: 'NetworkX: impact BFS with data-flow, cycles, dead code, coupling, risk scoring.' },
              { i: <MonitorSmartphone />, t: 'Experience Layer', d: 'Interactive map, Monaco code sync, impact mode and the grounded AI copilot.' },
            ].map((s, i) => (
              <motion.div key={s.t} initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.08 }} className="relative">
                <div className="glass relative z-10 mx-auto flex h-[72px] w-[72px] items-center justify-center rounded-2xl text-cyan-300 [&>svg]:h-7 [&>svg]:w-7">{s.i}</div>
                <div className="mt-4 text-center">
                  <div className="font-mono text-[11px] text-slate-500">0{i + 1}</div>
                  <div className="mt-1 font-semibold text-white">{s.t}</div>
                  <div className="mt-1.5 text-sm text-slate-400">{s.d}</div>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-7xl px-6 py-20">
        <div className="glass relative overflow-hidden rounded-3xl p-10 text-center md:p-14">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(139,92,246,0.18),transparent_60%)]" />
          <div className="relative">
            <h3 className="text-2xl font-semibold text-white md:text-3xl">See what breaks before you change it.</h3>
            <p className="mx-auto mt-3 max-w-xl text-slate-400">Open the UniBank Core atlas and trace how one Java method ripples through a DB2 table into the nightly COBOL batch.</p>
            <button className="btn-primary mt-7 px-5 py-2.5" onClick={runSample}>Explore the live demo <ArrowRight className="h-4 w-4" /></button>
          </div>
        </div>
      </section>

      {/* TEAM */}
      <section id="team" className="border-t border-white/[0.06] py-20">
        <div className="mx-auto max-w-7xl px-6">
          <SectionHead kicker="Team" title="Built for CODERED'26" sub="Round 2 prototype · Track 5 (Unisys) · PS02 Interactive Code Visualization Platform" />
          <div className="mx-auto mt-10 grid max-w-4xl gap-4 sm:grid-cols-2 md:grid-cols-4">
            {[['Kiran M', 'Team Lead'], ['Pradhyumna B U', 'Team Member'], ['Abhishek MS', 'Team Member'], ['Lithish Kumar P', 'Team Member']].map(([n, r], i) => (
              <div key={n} className="glass rounded-2xl p-5 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full text-lg font-semibold text-white" style={{ background: `linear-gradient(135deg, ${['#22d3ee', '#8b5cf6', '#f89820', '#22c55e'][i]}55, #0d1428)` }}>
                  {n.split(' ').map((w) => w[0]).slice(0, 2).join('')}
                </div>
                <div className="mt-3 font-medium text-white">{n}</div>
                <div className="text-xs text-slate-500">{r}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="border-t border-white/[0.06] py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-6 text-xs text-slate-500 md:flex-row">
          <div className="flex items-center gap-3"><Logo size={20} /> <span>CodeAtlas · MIT License · 2026</span></div>
          <div className="flex items-center gap-4">
            <a className="hover:text-slate-300" href={REPO_URL} target="_blank" rel="noreferrer">Source on GitHub</a>
            <a className="hover:text-slate-300" href="#how">Architecture</a>
            <span>Made for CODERED&apos;26</span>
          </div>
        </div>
      </footer>

      <AnalyzeOverlay open={!!overlay} title={overlay?.title ?? ''} steps={overlay?.steps ?? []} onCancel={() => { cancelled.current = true; setOverlay(null) }} />
    </div>
  )
}

function Stat({ value, label, source }: { value: string; label: string; source: string }) {
  return (
    <div className="bg-ink-950/40 px-8 py-10">
      <div className="text-3xl font-semibold tracking-tight text-white md:text-4xl"><span className="gradient-text">{value}</span></div>
      <div className="mt-2 text-sm text-slate-400">{label}</div>
      <div className="mt-2 text-[11px] text-slate-600">{source}</div>
    </div>
  )
}

function SectionHead({ kicker, title, sub }: { kicker: string; title: string; sub: string }) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <div className="section-label text-cyan-400/80">{kicker}</div>
      <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white md:text-4xl">{title}</h2>
      <p className="mt-3 text-slate-400">{sub}</p>
    </div>
  )
}

function Feature({ icon, title, text, color }: { icon: ReactNode; title: string; text: string; color: string }) {
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} className="glass group rounded-2xl p-6 transition hover:border-white/15">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl [&>svg]:h-5 [&>svg]:w-5" style={{ color, background: `${color}18`, boxShadow: `inset 0 0 0 1px ${color}40` }}>{icon}</div>
      <div className="mt-4 font-semibold text-white">{title}</div>
      <div className="mt-1.5 text-sm leading-relaxed text-slate-400">{text}</div>
    </motion.div>
  )
}
