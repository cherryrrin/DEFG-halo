import { useEffect, useRef } from 'react'
import { Pane } from 'tweakpane'
import { useHaloStore } from './store'

/** A Tweakpane panel with one slider. Scaffold only; see build step 4. */
export function Panel() {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const pane = new Pane({ container: containerRef.current ?? undefined, title: 'Halo' })
    const params = { speed: useHaloStore.getState().speed }
    pane
      .addBinding(params, 'speed', { min: 0, max: 5, step: 0.1 })
      .on('change', (event) => useHaloStore.getState().setSpeed(event.value))
    return () => pane.dispose()
  }, [])

  return (
    <div
      ref={containerRef}
      data-testid="halo-panel"
      style={{ position: 'fixed', top: 12, right: 12, width: 260 }}
    />
  )
}
