import { Moon, Sun } from 'lucide-react'
import { toggleTheme, useTheme } from '../lib/theme'

/** Light / dark switch. The icon shows the theme you would switch to. */
export function ThemeToggle() {
  const theme = useTheme()
  const next = theme === 'dark' ? 'light' : 'dark'
  return (
    <button className="icon-btn" onClick={toggleTheme} title={`Switch to ${next} theme (T)`} aria-label={`Switch to ${next} theme`}>
      {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  )
}
