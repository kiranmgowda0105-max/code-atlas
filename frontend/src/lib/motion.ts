// GSAP motion, kept to a few deliberate moments: the logo drawing itself, the landing hero
// assembling on load, the five product screens as they scroll in, and the workspace settling
// when it opens. Every animation sits inside gsap.matchMedia, so with reduced motion
// nothing moves and everything is simply there.
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'

gsap.registerPlugin(useGSAP, ScrollTrigger)
gsap.defaults({ ease: 'power3.out', duration: 0.7 })

export { gsap, ScrollTrigger, useGSAP }

export const MOTION_OK = '(prefers-reduced-motion: no-preference)'

/** Run `build` only when the user allows motion. Returns the matchMedia for cleanup. */
export function whenMotionOk(build: () => void) {
  const mm = gsap.matchMedia()
  mm.add(MOTION_OK, build)
  return mm
}

/**
 * The logo drawing itself: the sheet unfolds, the route is drawn from the first station to the
 * last, and the stations land one after another. Returns a timeline so callers can place it.
 */
export function logoTimeline(svg: SVGSVGElement | null, opts: { delay?: number } = {}) {
  const tl = gsap.timeline({ delay: opts.delay ?? 0 })
  if (!svg) return tl
  const sheet = svg.querySelector('[data-logo-sheet]')
  const fold = svg.querySelector('[data-logo-fold]')
  const route = svg.querySelector('[data-logo-route]')
  const stops = svg.querySelectorAll('[data-logo-stop]')
  tl.from(sheet, { scaleX: 0.35, opacity: 0, transformOrigin: '50% 50%', duration: 0.55, ease: 'power2.out' })
    .from(fold, { opacity: 0, duration: 0.3 }, '-=0.25')
    .fromTo(route, { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.7, ease: 'power2.inOut' }, '-=0.15')
    .from(stops, { scale: 0, transformOrigin: 'center', transformBox: 'fill-box', duration: 0.35, ease: 'back.out(2.4)', stagger: 0.18 }, '<')
  return tl
}

/** Wrap each word of `text` so a headline can rise word by word from behind its own baseline. */
export function splitWords(text: string) {
  return text.split(' ').map((w, i, a) => ({ w: i < a.length - 1 ? `${w} ` : w, i }))
}
