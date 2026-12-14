import { useState } from 'react'
import { Moon, Sun } from 'lucide-react'

export default function ThemeToggle({ className = '' }) {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme)
  const dark = theme !== 'light'
  const label = dark ? 'فعال‌کردن حالت روشن' : 'فعال‌کردن حالت تیره'

  function toggleTheme() {
    const next = dark ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    setTheme(next)
  }

  return (
    <button type="button" className={`header-icon-button ${className}`}
      aria-label={label} title={label} onClick={toggleTheme}>
      {dark ? <Sun size={19} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}
    </button>
  )
}
