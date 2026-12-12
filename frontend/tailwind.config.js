/** @type {import('tailwindcss').Config} */
// Two themes from one set of class names. Light (default): white sheets, graphite text, one
// ink-blue accent. Dark: the Prussian-ink blueprint. Token names come from the dark theme, so in
// light the slate scale runs the other way (slate-100 is the darkest text). Values: src/index.css.
const v = (name) => `rgb(var(--c-${name}) / <alpha-value>)`
const scale = (name, steps) => Object.fromEntries(steps.map((s) => [s, v(`${name}-${s}`)]))

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      // Every colour is a CSS variable of RGB channels (see index.css), so the same classes
      // render the light theme (default) and the dark blueprint theme.
      colors: {
        white: v('white'),
        ink: scale('ink', [950, 900, 850, 800, 700, 600]),
        slate: scale('slate', [50, 100, 200, 300, 400, 500, 600, 700, 800, 900]),
        cyan: scale('cyan', [200, 300, 400, 500, 600]),
        violet: scale('violet', [200, 300, 400, 500, 600]),
        signal: { DEFAULT: v('signal'), soft: v('signal-soft') },
        breach: { DEFAULT: v('breach'), soft: v('breach-soft') },
        ok: v('ok'),
        rule: v('rule'),
        paper: v('paper'),
        'on-accent': v('on-accent'),
        lang: Object.fromEntries(['java', 'cobol', 'python', 'sql', 'api', 'jcl'].map((k) => [k, v(`lang-${k}`)])),
      },
      fontFamily: {
        sans: ['"IBM Plex Sans"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"IBM Plex Sans Condensed"', '"IBM Plex Sans"', 'ui-sans-serif', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        panel: 'var(--shadow-panel)',
        float: 'var(--shadow-float)',
        glow: '0 0 0 1px rgb(var(--c-cyan-400) / .45)',
        violet: '0 0 0 1px rgb(var(--c-violet-400) / .45)',
      },
      keyframes: {
        shimmer: { '0%': { backgroundPosition: '-400px 0' }, '100%': { backgroundPosition: '400px 0' } },
        dash: { to: { strokeDashoffset: '-40' } },
      },
      animation: {
        shimmer: 'shimmer 1.6s linear infinite',
        dash: 'dash 1.2s linear infinite',
      },
    },
  },
  plugins: [],
}
