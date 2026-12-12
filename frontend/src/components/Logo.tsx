import { forwardRef, useRef } from 'react'
import { logoTimeline, useGSAP, whenMotionOk } from '../lib/motion'

/**
 * The CodeAtlas mark: a folded map sheet (three panels) with one route crossing it,
 * linking three stations. The last station is filled with the accent: "you are here".
 * Drawn in currentColor so it follows the theme; reads at 16px.
 */
export const LogoMark = forwardRef<SVGSVGElement, { size?: number; className?: string }>(function LogoMark({ size = 28, className }, ref) {
  return (
    <svg ref={ref} width={size} height={size} viewBox="0 0 32 32" aria-hidden className={className} data-logo>
      {/* folded sheet: three panels, alternating tilt */}
      <path data-logo-sheet d="M4 7.5 L11.5 5 L20.5 7.5 L28 5 V24.5 L20.5 27 L11.5 24.5 L4 27 Z" fill="currentColor" fillOpacity="0.07"
        stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path data-logo-fold d="M11.5 5 V24.5 M20.5 7.5 V27" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.2" />
      {/* the route */}
      <path data-logo-route d="M7.5 20.5 C 10 13, 14 12.5, 16 15.5 S 22 18, 24.5 10.5" fill="none" stroke="rgb(var(--c-cyan-400))" strokeWidth="2"
        strokeLinecap="round" pathLength={1} strokeDasharray="1" />
      <circle data-logo-stop cx="7.5" cy="20.5" r="2" fill="rgb(var(--c-ink-800))" stroke="currentColor" strokeWidth="1.5" />
      <circle data-logo-stop cx="16" cy="15.5" r="2" fill="rgb(var(--c-ink-800))" stroke="currentColor" strokeWidth="1.5" />
      <circle data-logo-stop cx="24.5" cy="10.5" r="2.7" fill="rgb(var(--c-cyan-400))" />
    </svg>
  )
})

/**
 * Logo with optional motion. `intro`: draws itself once on mount. Hovering the logo redraws the
 * route, a small reward for pointing at it.
 */
export function Logo({ size = 28, withText = false, intro = false }: { size?: number; withText?: boolean; intro?: boolean }) {
  const svg = useRef<SVGSVGElement>(null)
  const busy = useRef(false)
  useGSAP(() => {
    if (!intro) return
    const mm = whenMotionOk(() => { logoTimeline(svg.current) })
    return () => mm.revert()
  }, [intro])
  const replay = () => {
    if (busy.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    busy.current = true
    logoTimeline(svg.current).eventCallback('onComplete', () => { busy.current = false })
  }
  return (
    <span className="inline-flex items-center gap-2 text-slate-100" onMouseEnter={replay}>
      <LogoMark ref={svg} size={size} />
      {withText && <span className="font-display text-[17px] font-semibold tracking-tight text-slate-100">CodeAtlas</span>}
    </span>
  )
}
