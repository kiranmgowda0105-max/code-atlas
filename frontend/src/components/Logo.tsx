/** A survey triangulation: three stations, one fixed point. Reads at 16 px. */
export function Logo({ size = 28, withText = false }: { size?: number; withText?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
        <rect x="0.5" y="0.5" width="31" height="31" rx="6" fill="#13243B" stroke="#294566" />
        <g stroke="#BCCADC" strokeWidth="1.4" fill="none" strokeLinejoin="round">
          <path d="M7 24 L16 7 L25 21 Z" />
          <path d="M16 7 L16 17 M7 24 L16 17 L25 21" strokeDasharray="2 1.6" />
        </g>
        <circle cx="16" cy="7" r="2.4" fill="#E8EFF7" />
        <circle cx="7" cy="24" r="2.4" fill="#E8EFF7" />
        <circle cx="25" cy="21" r="2.4" fill="#E8EFF7" />
        <circle cx="16" cy="17" r="2.8" fill="#5FB4FF" />
      </svg>
      {withText && <span className="font-display text-[17px] font-semibold tracking-tight text-slate-100">CodeAtlas</span>}
    </span>
  )
}
