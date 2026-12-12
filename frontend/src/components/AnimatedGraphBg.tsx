import { useEffect, useRef } from 'react'

const COLORS = ['#22d3ee', '#8b5cf6', '#f89820', '#3b82f6', '#facc15', '#22c55e', '#ec4899']

/** Drifting constellation of code nodes for the hero background. */
export function AnimatedGraphBg({ density = 70 }: { density?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let w = 0
    let h = 0
    let raf = 0
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const mouse = { x: -9999, y: -9999 }
    type P = { x: number; y: number; vx: number; vy: number; r: number; c: string; pulse: number }
    let pts: P[] = []
    const resize = () => {
      w = canvas.clientWidth
      h = canvas.clientHeight
      canvas.width = w * dpr
      canvas.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const n = Math.round((density * w * h) / (1440 * 800))
      pts = Array.from({ length: Math.max(24, n) }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.25,
        vy: (Math.random() - 0.5) * 0.25,
        r: 1.2 + Math.random() * 2.6,
        c: COLORS[Math.floor(Math.random() * COLORS.length)],
        pulse: Math.random() * Math.PI * 2,
      }))
    }
    const onMove = (e: MouseEvent) => {
      const r = canvas.getBoundingClientRect()
      mouse.x = e.clientX - r.left
      mouse.y = e.clientY - r.top
    }
    const draw = () => {
      ctx.clearRect(0, 0, w, h)
      const maxD = 140
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i]
        for (let j = i + 1; j < pts.length; j++) {
          const b = pts[j]
          const dx = a.x - b.x
          const dy = a.y - b.y
          const d = Math.hypot(dx, dy)
          if (d < maxD) {
            const alpha = (1 - d / maxD) * 0.22
            const grad = ctx.createLinearGradient(a.x, a.y, b.x, b.y)
            grad.addColorStop(0, hexA(a.c, alpha))
            grad.addColorStop(1, hexA(b.c, alpha))
            ctx.strokeStyle = grad
            ctx.lineWidth = 0.8
            ctx.beginPath()
            ctx.moveTo(a.x, a.y)
            ctx.lineTo(b.x, b.y)
            ctx.stroke()
          }
        }
      }
      for (const p of pts) {
        const md = Math.hypot(p.x - mouse.x, p.y - mouse.y)
        const boost = md < 160 ? (1 - md / 160) * 2.2 : 0
        p.pulse += 0.02
        const r = p.r + Math.sin(p.pulse) * 0.4 + boost
        ctx.beginPath()
        ctx.fillStyle = hexA(p.c, 0.85)
        ctx.shadowColor = p.c
        ctx.shadowBlur = 8 + boost * 6
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2)
        ctx.fill()
        ctx.shadowBlur = 0
        if (!reduce) {
          p.x += p.vx
          p.y += p.vy
          if (p.x < -10) p.x = w + 10
          if (p.x > w + 10) p.x = -10
          if (p.y < -10) p.y = h + 10
          if (p.y > h + 10) p.y = -10
        }
      }
      raf = requestAnimationFrame(draw)
    }
    resize()
    draw()
    window.addEventListener('resize', resize)
    window.addEventListener('mousemove', onMove)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
      window.removeEventListener('mousemove', onMove)
    }
  }, [density])
  return <canvas ref={ref} className="absolute inset-0 h-full w-full" aria-hidden />
}

function hexA(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
}
