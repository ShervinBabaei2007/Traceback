import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

export type ThemePreference = 'light' | 'dark' | 'system'
export type TextSize = 'small' | 'medium' | 'large' | 'x-large'
export type Density = 'compact' | 'comfortable' | 'spacious'
export type ContentWidth = 'narrow' | 'wide' | 'full'

export interface Settings {
  theme: ThemePreference
  textSize: TextSize
  density: Density
  contentWidth: ContentWidth
  reduceMotion: boolean
  showSidebar: boolean
}

const STORAGE_KEY = 'traceback-settings'

const DEFAULTS: Settings = {
  theme: 'system',
  textSize: 'large',
  density: 'comfortable',
  contentWidth: 'wide',
  reduceMotion: false,
  showSidebar: true,
}

const ROOT_FONT_SIZE: Record<TextSize, number> = {
  small: 15,
  medium: 16,
  large: 18,
  'x-large': 20,
}

const CONTENT_WIDTH: Record<ContentWidth, number> = {
  narrow: 900,
  wide: 1200,
  full: 1600,
}

function load(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULTS
    const parsed = JSON.parse(raw) as Partial<Settings>
    // Migrate the old theme-only key so users don't lose their choice.
    const legacyTheme = localStorage.getItem('traceback-theme')
    const theme: ThemePreference =
      parsed.theme ??
      (legacyTheme === 'light' || legacyTheme === 'dark' ? legacyTheme : DEFAULTS.theme)
    return { ...DEFAULTS, ...parsed, theme }
  } catch {
    return DEFAULTS
  }
}

interface SettingsContextValue extends Settings {
  resolvedTheme: 'light' | 'dark'
  setTheme: (theme: ThemePreference) => void
  setTextSize: (size: TextSize) => void
  setDensity: (density: Density) => void
  setContentWidth: (width: ContentWidth) => void
  setReduceMotion: (reduce: boolean) => void
  setShowSidebar: (show: boolean) => void
  reset: () => void
}

const SettingsContext = createContext<SettingsContextValue | null>(null)

function prefersDark() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
}

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<Settings>(load)
  const [systemDark, setSystemDark] = useState<boolean>(prefersDark)

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const resolvedTheme: 'light' | 'dark' =
    settings.theme === 'system' ? (systemDark ? 'dark' : 'light') : settings.theme

  // Apply everything to the document: theme class, density, motion, width, font size.
  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('dark', resolvedTheme === 'dark')
    root.dataset.density = settings.density
    root.classList.toggle('reduce-motion', settings.reduceMotion)
    root.style.setProperty('--content-width', `${CONTENT_WIDTH[settings.contentWidth]}px`)
    const size = ROOT_FONT_SIZE[settings.textSize]
    root.style.fontSize = `${size}px`
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
    } catch {
      // storage may be unavailable (private mode); settings simply won't persist
    }
  }, [settings, resolvedTheme])

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => ({ ...prev, ...patch }))
  }, [])

  const value = useMemo<SettingsContextValue>(
    () => ({
      ...settings,
      resolvedTheme,
      setTheme: (theme) => update({ theme }),
      setTextSize: (textSize) => update({ textSize }),
      setDensity: (density) => update({ density }),
      setContentWidth: (contentWidth) => update({ contentWidth }),
      setReduceMotion: (reduceMotion) => update({ reduceMotion }),
      setShowSidebar: (showSidebar) => update({ showSidebar }),
      reset: () => setSettings(DEFAULTS),
    }),
    [settings, resolvedTheme, update],
  )

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
}

export function useSettings() {
  const ctx = useContext(SettingsContext)
  if (!ctx) throw new Error('useSettings must be used within a SettingsProvider')
  return ctx
}

/** Backward-compatible alias for the old theme provider. */
export function useTheme() {
  const { resolvedTheme, setTheme, theme } = useSettings()
  return {
    theme: resolvedTheme,
    preference: theme,
    toggle: () => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark'),
  }
}