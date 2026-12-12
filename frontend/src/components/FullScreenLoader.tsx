import { useRef } from 'react'
import { LogoMark } from './Logo'
import { gsap, useGSAP, whenMotionOk } from '../lib/motion'

/** Loading screen: the logo's route is surveyed again and again until the atlas is ready. */
export function FullScreenLoader({ label }: { label: string }) {
  const root = useRef<HTMLDivElement>(null)
  useGSAP(() => {
    const mm = whenMotionOk(() => {
      const q = gsap.utils.selector(root)
      gsap.from(root.current, { opacity: 0, duration: 0.4, ease: 'power1.out' })
      const tl = gsap.timeline({ repeat: -1, repeatDelay: 0.25 })
      tl.set(q('[data-logo-stop]'), { scale: 0, transformOrigin: 'center', transformBox: 'fill-box' })
        .fromTo(q('[data-logo-route]'), { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 1.1, ease: 'power2.inOut' })
        .to(q('[data-logo-stop]'), { scale: 1, duration: 0.35, ease: 'back.out(2.4)', stagger: 0.32 }, 0)
        .to(q('[data-logo-route]'), { strokeDashoffset: -1, duration: 0.7, ease: 'power2.in' }, '+=0.45')
        .to(q('[data-logo-stop]'), { scale: 0, duration: 0.25, ease: 'power2.in', stagger: 0.1 }, '<0.2')
      gsap.fromTo(q('[data-loader-bar]'), { xPercent: -100 }, { xPercent: 100, duration: 1.3, ease: 'power2.inOut', repeat: -1 })
    })
    return () => mm.revert()
  }, { scope: root })
  return (
    <div ref={root} className="blueprint flex h-screen flex-col items-center justify-center gap-5" role="status" aria-live="polite">
      <LogoMark size={56} className="text-slate-100" />
      <div className="text-[13.5px] text-slate-400">{label}</div>
      <div className="relative h-0.5 w-32 overflow-hidden rounded-full bg-ink-600">
        <span data-loader-bar className="absolute inset-0 rounded-full bg-cyan-400" />
      </div>
    </div>
  )
}
