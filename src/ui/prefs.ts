import { create } from 'zustand'

// Small interface preferences and "is a finger on a control right now" state. None of this
// is part of the recipe: it never changes the picture, only how the interface behaves.

const FADE_KEY = 'halo-fade-while-adjusting'
const ADVANCED_KEY = 'halo-advanced-open'

function readAdvanced(): Record<string, boolean> {
  try {
    const parsed = JSON.parse(localStorage.getItem(ADVANCED_KEY) ?? '{}')
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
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
