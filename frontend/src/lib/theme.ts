// Light / dark theme. Light is the default; the choice is remembered. index.html sets the class
// before first paint (no flash); this module keeps it in step and tells subscribers.
import { useSyncExternalStore } from 'react'
import { applyPalette } from './colors'

export type Theme = 'light' | 'dark'
const KEY = 'ca-theme'

function initial(): Theme {
  try {
    return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

let current: Theme = initial()
const subs = new Set<() => void>()

function apply(t: Theme) {
  document.documentElement.classList.toggle('dark', t === 'dark')
  applyPalette(t)
}
apply(current)

export function getTheme(): Theme {
  return current
}

export function setTheme(t: Theme) {
  if (t === current) return
  current = t
  try {
    localStorage.setItem(KEY, t)
  } catch {
    /* private mode: keep it for this visit */
  }
  apply(t)
  subs.forEach((f) => f())
}

export const toggleTheme = () => setTheme(current === 'dark' ? 'light' : 'dark')

export function subscribeTheme(f: () => void) {
  subs.add(f)
  return () => subs.delete(f)
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribeTheme, getTheme, getTheme)
}
