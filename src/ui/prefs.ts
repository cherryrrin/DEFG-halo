import { create } from 'zustand'

// Small interface preferences and "is a finger on a control right now" state. None of this
// is part of the recipe: it never changes the picture, only how the interface behaves.

const FADE_KEY = 'halo-fade-while-adjusting'
const ADVANCED_KEY = 'halo-advanced-open'
const RECENT_KEY = 'halo-recent-backgrounds'
/** How many recently used backgrounds are remembered. */
export const MAX_RECENT_BACKGROUNDS = 8

function readAdvanced(): Record<string, boolean> {
  try {
    const parsed = JSON.parse(localStorage.getItem(ADVANCED_KEY) ?? '{}')
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function readRecent(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
    return Array.isArray(parsed)
      ? parsed
          .filter((c): c is string => typeof c === 'string')
          .slice(0, MAX_RECENT_BACKGROUNDS)
      : []
  } catch {
    return []
  }
}

function readFade(): boolean {
  try {
    return localStorage.getItem(FADE_KEY) !== 'off'
  } catch {
    return true
  }
}

interface PrefsState {
  /** Phone: fade the controls sheet while a slider or gradient handle is being dragged. */
  fadeWhileAdjusting: boolean
  setFadeWhileAdjusting: (on: boolean) => void
  /** True from touching a slider or gradient handle until letting go. */
  adjusting: boolean
  /** Which sections' "Advanced" parts are open. Closed unless set; remembered between visits. */
  advancedOpen: Record<string, boolean>
  setAdvancedOpen: (id: string, open: boolean) => void
  /** The last backgrounds used (hex, newest first). Never part of the recipe. */
  recentBackgrounds: string[]
  rememberBackground: (hexes: string[]) => void
}

export const usePrefs = create<PrefsState>((set) => ({
  fadeWhileAdjusting: readFade(),
  setFadeWhileAdjusting: (on) => {
    try {
      localStorage.setItem(FADE_KEY, on ? 'on' : 'off')
    } catch {
      // Private mode: the choice just doesn't stick.
    }
    set({ fadeWhileAdjusting: on })
  },
  adjusting: false,
  recentBackgrounds: readRecent(),
  rememberBackground: (hexes) => {
    const seen = new Set<string>()
    const next = [...hexes, ...usePrefs.getState().recentBackgrounds]
      .map((h) => h.toUpperCase())
      .filter((h) => !seen.has(h) && seen.add(h))
      .slice(0, MAX_RECENT_BACKGROUNDS)
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next))
    } catch {
      // Private mode: the list just doesn't stick.
    }
    set({ recentBackgrounds: next })
  },
  advancedOpen: readAdvanced(),
  setAdvancedOpen: (id, open) => {
    const next = { ...usePrefs.getState().advancedOpen, [id]: open }
    try {
      localStorage.setItem(ADVANCED_KEY, JSON.stringify(next))
    } catch {
      // Private mode: the choice just doesn't stick.
    }
    set({ advancedOpen: next })
  },
}))

/**
 * Call when a slider or gradient handle is pressed. "Adjusting" lasts until the pointer is
 * lifted (or the touch is cancelled), wherever it ends up.
 */
export function beginAdjusting() {
  if (usePrefs.getState().adjusting) return
  usePrefs.setState({ adjusting: true })
  const end = () => {
    usePrefs.setState({ adjusting: false })
    window.removeEventListener('pointerup', end)
    window.removeEventListener('pointercancel', end)
  }
  window.addEventListener('pointerup', end)
  window.addEventListener('pointercancel', end)
}
