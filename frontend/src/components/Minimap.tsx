import { useEffect, useRef } from 'react'
import type { Core } from 'cytoscape'
import { IMPACT, MAP } from '../lib/colors'
import { useTheme } from '../lib/theme'

const W = 176
const H = 116

/** Lightweight minimap: draws node positions + the current viewport; click/drag to pan. */
export function Minimap({ cy }: { cy: Core | null }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const tf = useRef({ s: 1, ox: 0, oy: 0 })
  const theme = useTheme()

  useEffect(() => {
    if (!cy) return
    const canvas = ref.current!
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = W * dpr
    canvas.height = H * dpr
    const ctx = canvas.getContext('2d')!
    let queued = false
    const draw = () => {
      queued = false
      if (cy.destroyed()) return
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)
      const nodes = cy.nodes()
      if (nodes.empty()) return
      const bb = cy.elements().boundingBox()
      const s = Math.min((W - 12) / Math.max(1, bb.w), (H - 12) / Math.max(1, bb.h))
      const ox = (W - bb.w * s) / 2 - bb.x1 * s
      const oy = (H - bb.h * s) / 2 - bb.y1 * s
      tf.current = { s, ox, oy }
      nodes.forEach((n) => {
        if (n.isParent()) {
          const b = n.boundingBox()
          ctx.strokeStyle = MAP.frame
          ctx.lineWidth = 1
          ctx.strokeRect(b.x1 * s + ox, b.y1 * s + oy, b.w * s, b.h * s)
          return
        }
        const p = n.position()
        const faded = n.hasClass('faded')
        ctx.globalAlpha = faded ? 0.18 : 0.9
        ctx.fillStyle = n.hasClass('up') ? IMPACT.up : n.hasClass('down') ? IMPACT.down : n.hasClass('hl') ? IMPACT.hl : n.data('color')
        ctx.beginPath()
        ctx.arc(p.x * s + ox, p.y * s + oy, Math.max(1.6, (n.data('size') || 20) * s * 0.35), 0, Math.PI * 2)
        ctx.fill()
      })
      ctx.globalAlpha = 1
      const ext = cy.extent()
      ctx.strokeStyle = MAP.view
      ctx.fillStyle = MAP.viewFill
      ctx.lineWidth = 1.2
      const rx = ext.x1 * s + ox
      const ry = ext.y1 * s + oy
      ctx.fillRect(rx, ry, ext.w * s, ext.h * s)
      ctx.strokeRect(rx, ry, ext.w * s, ext.h * s)
    }
    const schedule = () => {
      if (!queued) {
        queued = true
        requestAnimationFrame(draw)
      }
    }
    cy.on('render', schedule)
    schedule()
    return () => {
      cy.off('render', schedule)
    }
  }, [cy, theme])

  const panTo = (e: React.MouseEvent) => {
    if (!cy) return
    const r = ref.current!.getBoundingClientRect()
    const { s, ox, oy } = tf.current
    const mx = (e.clientX - r.left - ox) / s
    const my = (e.clientY - r.top - oy) / s
    const z = cy.zoom()
    cy.pan({ x: cy.width() / 2 - mx * z, y: cy.height() / 2 - my * z })
  }

  return (
    <div className="absolute bottom-3 right-3 z-10 overflow-hidden rounded-md border border-rule bg-ink-850/95 shadow-panel">
      <canvas
        ref={ref}
        style={{ width: W, height: H, cursor: 'crosshair', display: 'block' }}
        onMouseDown={panTo}
        onMouseMove={(e) => e.buttons === 1 && panTo(e)}
        aria-label="Minimap"
      />
    </div>
  )
}
