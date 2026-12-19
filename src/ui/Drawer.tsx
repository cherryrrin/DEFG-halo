import { useEffect, useRef, useState } from 'react'
import { PanelContent } from './Panel'

/** Tablet: the controls slide in from the right over the canvas. */
export function Drawer() {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        button.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    panel.current?.focus()
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <>
      <button
        ref={button}
        type="button"
        className="halo-controls-button"
        data-testid="halo-controls-button"
        aria-expanded={open}
        aria-controls="halo-drawer"
        onClick={() => setOpen((v) => !v)}
      >
        {open ? 'Close' : 'Controls'}
      </button>
      {open && (
        <div
          className="halo-scrim"
          data-testid="halo-scrim"
          onClick={() => setOpen(false)}
        />
      )}
      <aside
        id="halo-drawer"
        ref={panel}
        tabIndex={-1}
        className="halo-panel"
        data-testid="halo-panel"
        data-mode="drawer"
        data-open={open || undefined}
        aria-label="Halo controls"
        inert={!open}
      >
        <PanelContent />
      </aside>
    </>
  )
}
