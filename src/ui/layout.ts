import { useSyncExternalStore } from 'react'

// Which layout to use, from the window width:
//   mobile  under 640px      bottom sheet with tabs
//   tablet  640 to 1023px    full-width canvas, controls in a slide-in drawer
//   desktop 1024px and up    canvas on the left, fixed-width control panel on the right
// The Mobile type tokens switch at the same 640px (see scripts/theme/build.ts).

export type Layout = 'mobile' | 'tablet' | 'desktop'

export const TABLET_MIN = 640
export const DESKTOP_MIN = 1024

export function layoutForWidth(width: number): Layout {
  return width >= DESKTOP_MIN ? 'desktop' : width >= TABLET_MIN ? 'tablet' : 'mobile'
}

const queries = [`(min-width: ${TABLET_MIN}px)`, `(min-width: ${DESKTOP_MIN}px)`]

function subscribe(onChange: () => void) {
  const lists = queries.map((q) => window.matchMedia(q))
  lists.forEach((l) => l.addEventListener('change', onChange))
  return () => lists.forEach((l) => l.removeEventListener('change', onChange))
}

export function useLayout(): Layout {
  return useSyncExternalStore(subscribe, () => layoutForWidth(window.innerWidth))
}
