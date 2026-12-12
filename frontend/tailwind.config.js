/** @type {import('tailwindcss').Config} */
// Blueprint identity: Prussian-ink surfaces, cyanotype-white text, one survey-blue
// accent, sodium-amber for impact. Palette names are kept (ink / slate / cyan) so
// every component picks the identity up from here.
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { 950: '#0A1422', 900: '#0D1A2B', 850: '#102034', 800: '#13243B', 700: '#1A3050', 600: '#294566' },
        slate: {
          50: '#F5F8FC', 100: '#EAF0F7', 200: '#DCE5F0', 300: '#BCCADC', 400: '#8DA4BF',
          500: '#6E87A4', 600: '#506884', 700: '#3A5170', 800: '#263C58', 900: '#172A42',
        },
        cyan: { 200: '#C6E3FF', 300: '#9CD0FF', 400: '#5FB4FF', 500: '#3E9BEF', 600: '#2A7FD1' },
        violet: { 200: '#E2D8FF', 300: '#CDBBFF', 400: '#B49BFF', 500: '#9A7CF5', 600: '#7E5FE0' },
        signal: '#FFB547',
        breach: '#FF6B5E',
        rule: '#294566',
        paper: '#E8EFF7',
        lang: { java: '#F59E42', cobol: '#7AA7FF', python: '#E9D25A', sql: '#4ED19A', api: '#F07AB8', jcl: '#C49BFF' },
      },
      fontFamily: {
        sans: ['"IBM Plex Sans"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"IBM Plex Sans Condensed"', '"IBM Plex Sans"', 'ui-sans-serif', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        panel: '0 1px 0 0 rgba(188,202,220,.05) inset, 0 12px 32px -16px rgba(3,8,16,.7)',
        float: '0 0 0 1px rgba(41,69,102,.9), 0 16px 40px -12px rgba(3,8,16,.75)',
        glow: '0 0 0 1px rgba(95,180,255,.45)',
        violet: '0 0 0 1px rgba(180,155,255,.45)',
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
