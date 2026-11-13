import React, { useEffect, useState } from 'react'
import { Moon, Sun } from 'lucide-react'

const themeKey = 'duefolio-theme'

function savedTheme() {
  try { return localStorage.getItem(themeKey) } catch { return null }
}

export default function ThemeToggle() {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'light')
  const dark = theme === 'dark'

  useEffect(() => {
    const system = matchMedia('(prefers-color-scheme: dark)')
    function sync() {
      const stored = savedTheme()
      const next = stored === 'light' || stored === 'dark' ? stored : system.matches ? 'dark' : 'light'
      document.documentElement.dataset.theme = next
      setTheme(next)
    }
    function onStorage(event) {
      if (event.key === themeKey || event.key === null) sync()
    }
    system.addEventListener('change', sync)
    window.addEventListener('storage', onStorage)
    return () => {
      system.removeEventListener('change', sync)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  function toggle() {
    const next = dark ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    try { localStorage.setItem(themeKey, next) } catch {}
    setTheme(next)
  }

  const Icon = dark ? Sun : Moon
  return <button className="icon-button theme-toggle" type="button"
    aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'} onClick={toggle}>
    <Icon key={theme} size={18} aria-hidden="true" />
  </button>
}
