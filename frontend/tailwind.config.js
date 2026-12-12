/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { 950: '#04060d', 900: '#070b17', 850: '#0a1020', 800: '#0d1428', 700: '#141d36', 600: '#1d2847' },
        cyan: { 300: '#67e8f9', 400: '#22d3ee', 500: '#06b6d4' },
        violet: { 300: '#c4b5fd', 400: '#a78bfa', 500: '#8b5cf6', 600: '#7c3aed' },
        lang: { java: '#f89820', cobol: '#3b82f6', python: '#facc15', sql: '#22c55e', api: '#ec4899' },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        glow: '0 0 0 1px rgba(34,211,238,.25), 0 8px 40px -8px rgba(34,211,238,.35)',
        violet: '0 0 0 1px rgba(139,92,246,.3), 0 8px 40px -8px rgba(139,92,246,.45)',
        panel: '0 1px 0 0 rgba(255,255,255,.04) inset, 0 20px 60px -20px rgba(0,0,0,.6)',
      },
      keyframes: {
        shimmer: { '0%': { backgroundPosition: '-400px 0' }, '100%': { backgroundPosition: '400px 0' } },
        pulseRing: { '0%': { transform: 'scale(.9)', opacity: '.8' }, '100%': { transform: 'scale(1.8)', opacity: '0' } },
        floaty: { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-6px)' } },
        dash: { to: { strokeDashoffset: '-40' } },
      },
      animation: {
        shimmer: 'shimmer 1.6s linear infinite',
        pulseRing: 'pulseRing 1.8s cubic-bezier(.2,.6,.3,1) infinite',
        floaty: 'floaty 5s ease-in-out infinite',
        dash: 'dash 1.2s linear infinite',
      },
    },
  },
  plugins: [],
}
