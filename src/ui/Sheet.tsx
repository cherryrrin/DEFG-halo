import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import { TABS, type TabId } from './Panel'
import { usePrefs } from './prefs'

// Mobile: the controls live in a bottom sheet with tabs. Three heights: collapsed (just
// the handle and tab bar), half and full. Only the handle and the tab bar drag the sheet;
// the content under them scrolls like any list. The canvas above refits to whatever space
// the sheet leaves (the sheet writes its height into --halo-sheet-h on the app element).

export type Snap = 'collapsed' | 'half' | 'full'
const SNAPS: Snap[] = ['collapsed', 'half', 'full']
const DRAG_THRESHOLD = 6
const HALF = 0.5
const FULL = 0.86

/** The three heights, from the room there is. Pure, so it can be tested. */
export function snapHeights(containerHeight: number, collapsed: number): number[] {
  const half = Math.max(collapsed, Math.round(containerHeight * HALF))
  const full = Math.max(half, Math.round(containerHeight * FULL))
  return [collapsed, half, full]
}

/** The snap to settle on: the nearest to where the sheet would glide to with a flick. */
export function settleIndex(heights: number[], height: number, velocity: number): number {
  const target = height - velocity * 160 // velocity is px/ms, positive = moving down
  let best = 0
  heights.forEach((h, i) => {
    if (Math.abs(h - target) < Math.abs(heights[best] - target)) best = i
  })
  return best
}

export function Sheet() {
  const [tab, setTab] = useState<TabId>('shapes')
  const [snap, setSnap] = useState<Snap>('half')
  const [room, setRoom] = useState({ container: 0, header: 0 })
  const [dragHeight, setDragHeight] = useState<number | null>(null)
  const sheetRef = useRef<HTMLElement>(null)
  const headerRef = useRef<HTMLDivElement>(null)
  const probeRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const justDragged = useRef(false)
  const adjusting = usePrefs((s) => s.adjusting)
  const fade = usePrefs((s) => s.fadeWhileAdjusting)

  // Measure the room: the app's height (it follows the browser toolbar and rotation) and
  // the header (handle + tab bar + the bottom safe area).
  const measure = useCallback(() => {
    const app = sheetRef.current?.parentElement
    const header = headerRef.current
    const probe = probeRef.current
    if (!app || !header || !probe) return
    setRoom({
      container: app.clientHeight,
      header: header.offsetHeight + probe.offsetHeight,
    })
  }, [])
  useLayoutEffect(() => {
    measure()
    const app = sheetRef.current?.parentElement
    const observer = new ResizeObserver(measure)
    if (app) observer.observe(app)
    if (headerRef.current) observer.observe(headerRef.current)
    window.visualViewport?.addEventListener('resize', measure)
    window.addEventListener('orientationchange', measure)
    return () => {
      observer.disconnect()
      window.visualViewport?.removeEventListener('resize', measure)
      window.removeEventListener('orientationchange', measure)
    }
  }, [measure])

  const heights = snapHeights(room.container, room.header)
  const settled = heights[SNAPS.indexOf(snap)]
  const height = dragHeight ?? settled

  // Tell the canvas how much room is left, and whether to glide or follow the finger.
  useLayoutEffect(() => {
    const app = sheetRef.current?.parentElement
    if (!app) return
    app.style.setProperty('--halo-sheet-h', `${height}px`)
    app.setAttribute('data-sheet', snap)
    if (dragHeight !== null) app.setAttribute('data-sheet-dragging', 'true')
    else app.removeAttribute('data-sheet-dragging')
  }, [height, snap, dragHeight])
  useEffect(
    () => () => {
      const app = sheetRef.current?.parentElement
      app?.style.removeProperty('--halo-sheet-h')
      app?.removeAttribute('data-sheet')
      app?.removeAttribute('data-sheet-dragging')
    },
    [],
  )

  // ---- dragging the handle or the tab bar ----
  // The move and release are followed on the window, so the drag keeps going when the
  // finger leaves the strip (which it does, as soon as the sheet gets taller).
  const heightsRef = useRef(heights)
  useLayoutEffect(() => {
    heightsRef.current = heights
  })
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    const id = event.pointerId
    const state = {
      startY: event.clientY,
      startHeight: height,
      active: false,
      samples: [{ y: event.clientY, t: event.timeStamp }],
    }
    const clamp = (y: number) =>
      Math.min(
        heightsRef.current[2],
        Math.max(heightsRef.current[0], state.startHeight - (y - state.startY)),
      )
    const move = (e: globalThis.PointerEvent) => {
      if (e.pointerId !== id) return
      if (!state.active) {
        if (Math.abs(e.clientY - state.startY) < DRAG_THRESHOLD) return
        state.active = true
      }
      state.samples.push({ y: e.clientY, t: e.timeStamp })
      if (state.samples.length > 4) state.samples.shift()
      setDragHeight(clamp(e.clientY))
    }
    const end = (e: globalThis.PointerEvent) => {
      if (e.pointerId !== id) return
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      if (!state.active) return
      justDragged.current = true
      setTimeout(() => (justDragged.current = false), 0)
      const first = state.samples[0]
      const last = state.samples[state.samples.length - 1]
      const velocity = last.t > first.t ? (last.y - first.y) / (last.t - first.t) : 0
      setSnap(SNAPS[settleIndex(heightsRef.current, clamp(e.clientY), velocity)])
      setDragHeight(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }

  // ---- taps ----
  const chooseTab = (id: TabId) => {
    if (justDragged.current) return
    if (snap === 'collapsed') {
      setTab(id)
      setSnap('half')
    } else if (id === tab) {
      setSnap('collapsed')
    } else {
      setTab(id)
      bodyRef.current?.scrollTo({ top: 0 })
    }
  }
  const tapHandle = () => {
    if (justDragged.current) return
    setSnap(snap === 'collapsed' ? 'half' : snap === 'half' ? 'full' : 'half')
  }
  const handleKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const at = SNAPS.indexOf(snap)
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      setSnap(SNAPS[Math.min(2, Math.max(0, at + (event.key === 'ArrowUp' ? 1 : -1)))])
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      tapHandle()
    }
  }

  const Active = TABS.find((t) => t.id === tab)!.Content
  return (
    <section
      ref={sheetRef}
      className="halo-sheet"
      data-testid="halo-sheet"
      data-snap={snap}
      data-dragging={dragHeight !== null || undefined}
      data-adjusting={(adjusting && fade) || undefined}
      aria-label="Halo controls"
      style={{ height }}
    >
      <div ref={headerRef} className="halo-sheet-header" onPointerDown={onPointerDown}>
        <div
          className="halo-sheet-handle"
          data-testid="halo-sheet-handle"
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize controls"
          aria-valuemin={0}
          aria-valuemax={2}
          aria-valuenow={SNAPS.indexOf(snap)}
          aria-valuetext={snap}
          tabIndex={0}
          onClick={tapHandle}
          onKeyDown={handleKey}
        >
          <span className="halo-sheet-grip" aria-hidden="true" />
        </div>
        <div className="halo-sheet-tabs" role="tablist" aria-label="Control groups">
          {TABS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`halo-tab-${id}`}
              aria-selected={id === tab}
              aria-controls="halo-tabpanel"
              className="halo-sheet-tab"
              data-testid={`halo-tab-${id}`}
              onClick={() => chooseTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div
        ref={bodyRef}
        id="halo-tabpanel"
        className="halo-sheet-body"
        data-testid="halo-sheet-body"
        role="tabpanel"
        aria-labelledby={`halo-tab-${tab}`}
        inert={snap === 'collapsed' && dragHeight === null}
      >
        <Active />
      </div>
      <div ref={probeRef} className="halo-sheet-safe" aria-hidden="true" />
    </section>
  )
}
