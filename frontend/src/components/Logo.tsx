export function Logo({ size = 28, withText = false }: { size?: number; withText?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
        <defs>
          <linearGradient id="ca-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#22d3ee" />
            <stop offset="1" stopColor="#8b5cf6" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="15" fill="#0a1020" stroke="rgba(255,255,255,.08)" />
        <g stroke="url(#ca-g)" strokeWidth="3" fill="none" strokeLinecap="round">
          <path d="M18 44 L32 20 L46 40 L18 44" />
          <path d="M32 20 L32 34 L46 40" />
          <path d="M32 34 L18 44" />
        </g>
        <g fill="url(#ca-g)">
          <circle cx="32" cy="20" r="5" />
          <circle cx="18" cy="44" r="5" />
          <circle cx="46" cy="40" r="5" />
          <circle cx="32" cy="34" r="3.5" />
        </g>
      </svg>
      {withText && (
        <span className="text-[17px] font-semibold tracking-tight text-white">
          Code<span className="gradient-text">Atlas</span>
        </span>
      )}
    </span>
  )
}
