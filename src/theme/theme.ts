import { create } from 'zustand'

// Light/Dark for Halo's own interface. Follows the operating system until the user
// picks one; that choice is remembered. The page just carries data-theme="light|dark"
// on <html>, and the Mapped tokens do the rest (see tokens.generated.css).

export type ThemePreference = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

export const THEME_STORAGE_KEY = 'halo-theme'

export function resolveTheme(
  preference: ThemePreference,
  systemDark: boolean,
): ResolvedTheme {
  if (preference === 'system') return systemDark ? 'dark' : 'light'
  return preference
}

const hasWindow = typeof window !== 'undefined'
const darkQuery = hasWindow
  ? window.matchMedia('(prefers-color-scheme: dark)')
  : undefined

function readStoredPreference(): ThemePreference {
  if (!hasWindow) return 'system'
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY)
    return stored === 'light' || stored === 'dark' ? stored : 'system'
  } catch {
    return 'system' // storage blocked: just follow the OS
  }
}

interface ThemeState {
  preference: ThemePreference
  systemDark: boolean
  setPreference: (preference: ThemePreference) => void
}

export const useThemeStore = create<ThemeState>((set) => ({
  preference: readStoredPreference(),
  systemDark: darkQuery?.matches ?? false,
  setPreference: (preference) => {
    try {
      if (preference === 'system') window.localStorage.removeItem(THEME_STORAGE_KEY)
      else window.localStorage.setItem(THEME_STORAGE_KEY, preference)
    } catch {
      // Not remembered between visits, but still applied now.
    }
    set({ preference })
  },
}))

export function useResolvedTheme(): ResolvedTheme {
  return useThemeStore((state) => resolveTheme(state.preference, state.systemDark))
}

function apply() {
  const { preference, systemDark } = useThemeStore.getState()
  document.documentElement.dataset.theme = resolveTheme(preference, systemDark)
}

/** Call once at startup, before the first render. */
export function initTheme() {
  apply()
  useThemeStore.subscribe(apply)
  darkQuery?.addEventListener('change', (event) => {
    useThemeStore.setState({ systemDark: event.matches })
  })
}
