import { useRef, useState, type DragEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Check, FileArchive, Github, Minus } from 'lucide-react'
import { AnalyzeOverlay, type Step } from '../components/AnalyzeOverlay'
import { BackendPill } from '../components/BackendPill'
import { Logo } from '../components/Logo'
import { ThemeToggle } from '../components/ThemeToggle'
import { useToast } from '../components/Toasts'
import { API_URL, api, getStatus, waitForBackend } from '../lib/api'
import { SAMPLE_ID, loadSampleData, register } from '../lib/analysis'
import { langName } from '../lib/colors'
import { useTheme } from '../lib/theme'
import { gsap, splitWords, useGSAP, whenMotionOk } from '../lib/motion'
import type { GraphData } from '../lib/types'

const REPO_URL = 'https://github.com/kiranmgowda0105-max/code-atlas'
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const HEADLINE = 'Survey a legacy system before you change it.'

/** The questions a modernization team asks first, each answered by one screen of the product. */
const QUESTIONS = [
  { q: 'What breaks if we change this?', a: 'Pick any method, paragraph, table or job step. Impact follows calls and shared tables across languages, scores the risk and lists the tests to run.', img: '/shots/impact.jpg' },
  { q: 'What does the nightly batch actually do?', a: 'JCL jobs become steps linked to the COBOL and Python programs they run and the datasets they pass between them, with their run conditions in plain English.', img: '/shots/jcl.jpg' },
  { q: 'Who writes to this table?', a: 'A create / read / update / delete matrix across every language. Each cell opens the exact SQL statement. Tables written from two languages are flagged.', img: '/shots/crud.jpg' },
  { q: 'Which business rules are buried in the code?', a: 'Formulas, thresholds, validations and decision tables are pulled out of COBOL, Java and Python, and copies that disagree are flagged, down to the rounding mode.', img: '/shots/rules.jpg' },
  { q: 'What should we migrate first?', a: 'Service candidates grouped by the data they share, scored for readiness and ordered into strangler-fig waves, with the seams to cut along.', img: '/shots/plan.jpg' },
]

type Mark = 'yes' | 'part' | 'no'
const COMPARE: { cap: string; suites: Mark; dev: Mark; note?: string }[] = [
  { cap: 'COBOL, JCL, Java, Python and SQL in one graph', suites: 'yes', dev: 'part' },
  { cap: 'Batch job lineage from JCL', suites: 'yes', dev: 'no' },
  { cap: 'CRUD matrix: program by table', suites: 'yes', dev: 'no' },
  { cap: 'Business-rule extraction with source lines', suites: 'part', dev: 'no', note: 'Usually a separate add-on' },
  { cap: 'Cross-language change impact with a risk score', suites: 'yes', dev: 'part' },
  { cap: 'Migration waves and service candidates', suites: 'part', dev: 'no' },
  { cap: 'Plain-English Q&A where every claim cites a line', suites: 'part', dev: 'part' },
  { cap: 'Runs in a browser with no install, even offline', suites: 'no', dev: 'no' },
]

export default function Landing() {
  const theme = useTheme()
  const shots = theme === 'dark' ? '/shots/dark/' : '/shots/'
  const hero = useRef<HTMLElement>(null)
  // One load sequence: the headline rises word by word, the copy follows, then the product
  // sheet unrolls left to right and its title block settles on it. Below the fold, each
  // product screen unrolls once as it scrolls into view.
  useGSAP(() => {
    const mm = whenMotionOk(() => {
      const q = gsap.utils.selector(hero)
      const tl = gsap.timeline({ delay: 0.05 })
      tl.from(q('[data-word]'), { yPercent: 110, duration: 0.7, stagger: 0.04, ease: 'power4.out' })
        .from(q('[data-hero="fade"]'), { y: 14, opacity: 0, stagger: 0.09, duration: 0.6 }, '-=0.45')
        .fromTo(q('[data-hero="sheet"]'), { clipPath: 'inset(0 100% 0 0 round 8px)' }, { clipPath: 'inset(0 0% 0 0 round 8px)', duration: 1.1, ease: 'power3.inOut' }, 0.2)
        .from(q('[data-hero="shot"]'), { scale: 1.06, duration: 1.6, ease: 'power2.out' }, '<')
        .from(q('[data-hero="caption"]'), { y: 16, opacity: 0, duration: 0.6 }, '-=0.5')
      gsap.utils.toArray<HTMLElement>(document.querySelectorAll('[data-reveal]')).forEach((el) => {
        const text = el.parentElement?.querySelector('[data-reveal-text]')
        const t = gsap.timeline({ scrollTrigger: { trigger: el, start: 'top 82%', once: true } })
        t.fromTo(el, { clipPath: 'inset(0 0 100% 0 round 8px)' }, { clipPath: 'inset(0 0 0% 0 round 8px)', duration: 0.9, ease: 'power3.inOut' })
          .from(el.querySelector('img'), { scale: 1.05, duration: 1.2, ease: 'power2.out' }, '<')
        if (text) t.from(text.children, { y: 12, opacity: 0, stagger: 0.08, duration: 0.6 }, '<0.15')
      })
    })
    return () => mm.revert()
  }, { scope: hero })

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
    { label: 'Extracting rules, data access and migration plan…', status: 'pending' },
    { label: 'Drawing the map', status: 'pending' },
  ]

  async function revealSteps(data: GraphData, offset: number, fast: boolean) {
    const s = data.stats
    const langs = Object.keys(s.languages).map(langName).join(', ')
    const ex = data.extras
    const d = fast ? 120 : 380
    mark(offset, 'active')
    await sleep(d)
    mark(offset, 'done', langs, `Detected ${Object.keys(s.languages).length} languages`)
    mark(offset + 1, 'active', `${s.files} files, ${s.loc.toLocaleString()} lines`, `Parsing ${s.files} files…`)
    await sleep(d * 1.3)
    mark(offset + 1, 'done', `${s.files} files, ${s.loc.toLocaleString()} lines`, `Parsed ${s.files} files`)
    mark(offset + 2, 'active', undefined, `Building graph: ${s.nodes} nodes, ${s.edges} edges…`)
    await sleep(d * 1.2)
    mark(offset + 2, 'done', `${s.unresolved_calls} dynamic calls flagged, ${s.low_confidence_edges ?? 0} guessed links marked`, `Built graph: ${s.nodes} nodes, ${s.edges} edges`)
    mark(offset + 3, 'active')
    await sleep(d)
    mark(offset + 3, 'done', ex ? `${ex.rules?.summary.business ?? 0} business rules, ${ex.crud?.tables.length ?? 0} tables and datasets, ${ex.modernize?.summary.candidates ?? 0} service candidates` : `completed in ${s.analysis_ms} ms`)
    mark(offset + 4, 'active')
    await sleep(d * 0.6)
    mark(offset + 4, 'done')
  }

  async function runSample() {
    cancelled.current = false
    setOverlay({ title: 'UniBank Core: COBOL, JCL, Java, Python and SQL', steps: baseSteps(false) })
    try {
      const data = await loadSampleData()
      register(data, true)
      await revealSteps(data, 0, false)
      if (!cancelled.current) nav(`/atlas/${SAMPLE_ID}`)
    } catch {
      toast('error', 'The sample did not load', 'Refresh the page and try again.')
      setOverlay(null)
    }
  }

  async function runRemote(title: string, call: () => Promise<GraphData>) {
    if (!API_URL) {
      toast('info', 'Live analysis needs the server', 'This deployment runs in the browser only, so the UniBank Core sample opens instead.')
      return runSample()
    }
    cancelled.current = false
    setOverlay({ title, steps: baseSteps(true) })
    mark(0, 'active', getStatus() === 'live' ? 'connected' : 'the free-tier server is waking up, up to 60 seconds…')
    const ok = await waitForBackend()
    if (cancelled.current) return
    if (!ok) {
      mark(0, 'error', 'server unreachable')
      toast('error', 'The analysis server is offline', 'Try again in a minute, or open the UniBank Core sample.')
      await sleep(1200)
      setOverlay(null)
      return
    }
    mark(0, 'done', 'connected')
    mark(1, 'active', 'uploading and extracting…')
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
    if (!/\.zip$/i.test(f.name)) return toast('error', 'Choose a .zip archive')
    if (f.size > 20 * 1024 * 1024) return toast('error', 'That archive is over 20 MB', 'Zip only the source folders and try again.')
    runRemote(f.name.replace(/\.zip$/i, ''), () => api.analyzeZip(f))
  }
  const onGithub = () => {
    const u = url.trim()
    if (!/^(https?:\/\/)?(www\.)?github\.com\/[\w.-]+\/[\w.-]+/.test(u)) return toast('error', 'Paste a public GitHub repository URL', 'For example https://github.com/owner/repo')
    runRemote(u.replace(/^(https?:\/\/)?(www\.)?github\.com\//, ''), () => api.analyzeGithub(u))
  }
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDrag(false)
    onZip(e.dataTransfer.files?.[0])
  }

  return (
    <div className="min-h-screen bg-ink-900 text-slate-200">
      {/* NAV */}
      <header className="sticky top-0 z-40 border-b border-rule bg-ink-900/95 backdrop-blur" data-hero="nav">
        <div className="mx-auto flex h-14 max-w-[1280px] items-center justify-between px-6">
          <Logo withText intro />
          <nav className="hidden items-center gap-1 text-[14px] md:flex" aria-label="Sections">
            <a href="#questions" className="btn-ghost">What it answers</a>
            <a href="#compare" className="btn-ghost">Compared</a>
            <a href="#how" className="btn-ghost">How it works</a>
            <a href="#team" className="btn-ghost">Team</a>
            <a href={REPO_URL} target="_blank" rel="noreferrer" className="btn-ghost"><Github className="h-4 w-4" /> Source</a>
          </nav>
          <div className="flex items-center gap-3">
            <BackendPill />
            <ThemeToggle />
            <button className="btn-primary hidden sm:inline-flex" onClick={runSample}>Open the demo</button>
          </div>
        </div>
      </header>

      {/* HERO: the product itself, drawn as a survey sheet */}
      <section ref={hero} className="blueprint border-b border-rule">
        <div className="mx-auto grid max-w-[1280px] items-center gap-12 px-6 py-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:py-20">
          <div>
            <h1 className="font-display text-[44px] font-semibold leading-[1.04] text-white md:text-[56px]" aria-label={HEADLINE}>
              {splitWords(HEADLINE).map(({ w, i }) => (
                <span key={i} aria-hidden className="inline-block overflow-hidden pb-[0.08em] align-bottom"><span data-word className="inline-block">{w}</span></span>
              ))}
            </h1>
            <p data-hero="fade" className="mt-5 max-w-[34rem] text-[17px] leading-relaxed text-slate-300">
              CodeAtlas maps COBOL, JCL, Java, Python and SQL into one navigable graph. See what a change will break, which programs write each table, the business rules hidden in the code, and a migration order you can defend.
            </p>
            <div data-hero="fade" className="mt-8 flex flex-wrap items-center gap-3">
              <button className="btn-primary h-11 px-5 text-[15px]" onClick={runSample}>Open the UniBank demo <ArrowRight className="h-4 w-4" /></button>
              <span className="text-[13px] text-slate-400">31 files, 5 languages. Runs in your browser, no sign-up.</span>
            </div>

            <div data-hero="fade" className="mt-10 border-t border-rule pt-5">
              <div className="text-[13px] font-medium text-slate-300">Or map your own code</div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div
                  onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
                  onDragLeave={() => setDrag(false)}
                  onDrop={onDrop}
                  onClick={() => fileRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && fileRef.current?.click()}
                  className={`flex cursor-pointer items-center gap-3 rounded-md border border-dashed px-3 py-2.5 transition-colors ${drag ? 'border-cyan-400 bg-cyan-400/10' : 'border-rule hover:border-slate-500'}`}
                >
                  <FileArchive className="h-4 w-4 shrink-0 text-slate-400" />
                  <span className="text-[13px] text-slate-300">Drop a .zip, up to 20 MB</span>
                  <input ref={fileRef} type="file" accept=".zip" className="hidden" onChange={(e) => onZip(e.target.files?.[0])} />
                </div>
                <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); onGithub() }}>
                  <input className="input h-10 text-[13px]" placeholder="github.com/owner/repo" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Public GitHub repository URL" />
                  <button className="btn-outline h-10 shrink-0 px-3" type="submit" aria-label="Map this repository"><ArrowRight className="h-4 w-4" /></button>
                </form>
              </div>
            </div>
          </div>

          <figure className="relative">
            <div data-hero="sheet" className="overflow-hidden rounded-lg border border-rule bg-ink-950 p-1.5 shadow-float">
              <img data-hero="shot" src={`${shots}hero.jpg`} alt="CodeAtlas showing the impact of changing LoanService.calcInterest: 33 places may break across Java, DB2, the COBOL batch and its JCL job" className="block w-full rounded" width={1336} height={900} />
            </div>
            {/* engineering-drawing title block */}
            <figcaption data-hero="caption" className="absolute -bottom-6 right-4 grid grid-cols-[auto_auto_auto] rounded-md border border-rule bg-ink-800 text-[12px] shadow-float">
              <div className="border-r border-rule px-3 py-1.5"><div className="text-[11px] text-slate-500">Sheet</div><div className="font-medium text-slate-100">UniBank Core</div></div>
              <div className="border-r border-rule px-3 py-1.5"><div className="text-[11px] text-slate-500">Subject</div><div className="font-medium text-slate-100">Impact of calcInterest</div></div>
              <div className="px-3 py-1.5"><div className="text-[11px] text-slate-500">Risk</div><div className="font-medium text-breach">100 of 100</div></div>
            </figcaption>
          </figure>
        </div>
      </section>

      {/* QUESTIONS */}
      <section id="questions" className="border-b border-rule">
        <div className="mx-auto max-w-[1280px] px-6 py-20">
          <h2 className="max-w-2xl font-display text-[34px] font-semibold leading-tight text-white">Five questions every modernization starts with</h2>
          <p className="mt-3 max-w-2xl text-[16px] text-slate-400">Each one is a single screen in CodeAtlas, answered from the code itself and linked to the line it came from.</p>
          <div className="mt-12 space-y-16">
            {QUESTIONS.map((x, i) => (
              <div key={x.q} className={`grid items-center gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] ${i % 2 ? 'lg:[&>*:first-child]:order-2 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)]' : ''}`}>
                <div data-reveal-text>
                  <h3 className="font-display text-[24px] font-semibold leading-snug text-white">{x.q}</h3>
                  <p className="mt-3 text-[15.5px] leading-relaxed text-slate-300">{x.a}</p>
                </div>
                <div data-reveal className="overflow-hidden rounded-lg border border-rule bg-ink-950 p-1">
                  <img src={x.img.replace('/shots/', shots)} alt="" loading="lazy" className="block w-full" width={1336} height={900} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* COMPARISON */}
      <section id="compare" className="border-b border-rule bg-ink-850">
        <div className="mx-auto max-w-[1280px] px-6 py-20">
          <h2 className="max-w-2xl font-display text-[34px] font-semibold leading-tight text-white">Where it sits next to the tools you know</h2>
          <p className="mt-3 max-w-3xl text-[16px] text-slate-400">
            Enterprise suites such as CAST Imaging, IBM ADDI and OpenText Enterprise Analyzer cover most of this behind a server install and a licence. Developer tools such as SciTools Understand, SonarQube and Sourcegraph are easier to start but stop at one language or at search. Based on public product documentation, not a benchmark.
          </p>
          <div className="mt-10 overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-[14.5px]">
              <thead>
                <tr className="border-b border-rule text-[13px] text-slate-400">
                  <th className="py-3 pr-4 font-medium">Capability</th>
                  <th className="w-[170px] px-4 py-3 font-medium">Enterprise suites</th>
                  <th className="w-[170px] px-4 py-3 font-medium">Developer tools</th>
                  <th className="w-[170px] bg-cyan-400/10 px-4 py-3 font-semibold text-cyan-200">CodeAtlas</th>
                </tr>
              </thead>
              <tbody>
                {COMPARE.map((r) => (
                  <tr key={r.cap} className="border-b border-rule/60">
                    <td className="py-3 pr-4 text-slate-200">{r.cap}{r.note && <span className="ml-2 text-[12.5px] text-slate-500">{r.note}</span>}</td>
                    <td className="px-4 py-3"><MarkCell m={r.suites} /></td>
                    <td className="px-4 py-3"><MarkCell m={r.dev} /></td>
                    <td className="bg-cyan-400/10 px-4 py-3"><MarkCell m="yes" strong /></td>
                  </tr>
                ))}
                <tr>
                  <td className="py-3 pr-4 text-slate-200">Cost</td>
                  <td className="px-4 py-3 text-slate-400">Enterprise licence</td>
                  <td className="px-4 py-3 text-slate-400">Free to per seat</td>
                  <td className="bg-cyan-400/10 px-4 py-3 font-medium text-cyan-200">Open source, MIT</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-6 max-w-3xl text-[14px] text-slate-400">Not covered yet: PL/I and Assembler, CICS transaction maps, column-level lineage, and codebases beyond about 2,000 files.</p>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section id="how" className="border-b border-rule">
        <div className="mx-auto max-w-[1280px] px-6 py-20">
          <h2 className="max-w-2xl font-display text-[34px] font-semibold leading-tight text-white">From source files to a map in about a second</h2>
          <ol className="mt-12 grid gap-px border border-rule bg-rule md:grid-cols-5">
            {[
              ['Read', 'A ZIP, a public GitHub repository or the bundled sample. Language is detected per file.'],
              ['Parse', 'COBOL paragraphs, CALLs and EXEC SQL; JCL steps and datasets; Java and Python calls; SQL DDL.'],
              ['Join', 'One graph. Shared tables and job steps link a Java service to the COBOL batch that touches the same rows.'],
              ['Analyse', 'Impact, CRUD matrix, business rules, cycles, dead code and a migration plan. Guessed links stay marked.'],
              ['Explore', 'Zoom from system to function, follow code side by side, take the tour, ask questions, export the report.'],
            ].map(([t, d], i) => (
              <li key={t} className="bg-ink-900 p-5">
                <div className="font-display text-[15px] font-semibold text-slate-500 tabular">{i + 1}</div>
                <div className="mt-1 font-display text-[19px] font-semibold text-white">{t}</div>
                <p className="mt-2 text-[14px] leading-relaxed text-slate-400">{d}</p>
              </li>
            ))}
          </ol>
          <div className="mt-10 flex flex-wrap items-center gap-4">
            <button className="btn-primary h-11 px-5 text-[15px]" onClick={runSample}>Open the UniBank demo <ArrowRight className="h-4 w-4" /></button>
            <a href={REPO_URL} target="_blank" rel="noreferrer" className="btn-outline h-11 px-5 text-[15px]"><Github className="h-4 w-4" /> Read the source</a>
          </div>
        </div>
      </section>

      {/* TEAM */}
      <section id="team" className="border-b border-rule">
        <div className="mx-auto max-w-[1280px] px-6 py-16">
          <h2 className="font-display text-[26px] font-semibold text-white">Built for CODERED&apos;26</h2>
          <p className="mt-2 text-[15px] text-slate-400">Track 5 (Unisys), problem statement PS02: interactive code visualization.</p>
          <ul className="mt-8 grid gap-px border border-rule bg-rule sm:grid-cols-2 md:grid-cols-4">
            {[['Kiran M', 'Team lead'], ['Pradhyumna B U', 'Team member'], ['Abhishek MS', 'Team member'], ['Lithish Kumar P', 'Team member']].map(([n, r]) => (
              <li key={n} className="bg-ink-900 px-5 py-4">
                <div className="text-[15px] font-medium text-white">{n}</div>
                <div className="text-[13px] text-slate-400">{r}</div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <footer className="py-8">
        <div className="mx-auto flex max-w-[1280px] flex-col items-center justify-between gap-3 px-6 text-[13px] text-slate-500 md:flex-row">
          <div className="flex items-center gap-3"><Logo size={20} /> <span>CodeAtlas, MIT licence, 2026</span></div>
          <div className="flex items-center gap-5">
            <a className="hover:text-slate-300" href={REPO_URL} target="_blank" rel="noreferrer">Source on GitHub</a>
            <a className="hover:text-slate-300" href="#how">How it works</a>
          </div>
        </div>
      </footer>

      <AnalyzeOverlay open={!!overlay} title={overlay?.title ?? ''} steps={overlay?.steps ?? []} onCancel={() => { cancelled.current = true; setOverlay(null) }} />
    </div>
  )
}

function MarkCell({ m, strong }: { m: Mark; strong?: boolean }) {
  if (m === 'yes') return <span className={`inline-flex items-center gap-1.5 ${strong ? 'font-medium text-cyan-200' : 'text-slate-200'}`}><Check className="h-4 w-4" /> Yes</span>
  if (m === 'part') return <span className="inline-flex items-center gap-1.5 text-slate-400"><span className="inline-block h-2 w-2 rounded-full border border-slate-400" style={{ background: 'linear-gradient(90deg,rgb(var(--c-slate-400)) 50%,transparent 50%)' }} /> Partly</span>
  return <span className="inline-flex items-center gap-1.5 text-slate-500"><Minus className="h-4 w-4" /> No</span>
}
