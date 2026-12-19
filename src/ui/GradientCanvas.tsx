import { useEffect, useRef } from 'react'
import { compileRecipe } from '../engine/compile'
import { recipeAtSize } from '../engine/export'
import { createAuraRenderer, type AuraRenderer } from '../engine/renderer'
import { useLayout, type Layout } from './layout'
import { usePrefs } from './prefs'
import { previewScale } from './quality'
import { canvasBaseHex, useHaloStore } from './store'

/** After a change, how long a phone keeps drawing at reduced quality before it sharpens. */
const SETTLE_MS = 220

/**
 * The artboard. Its pixel size comes from the recipe, never from the window, so the same
 * recipe always draws the same picture; CSS only scales it to fit. On a phone the live
 * preview is drawn at a smaller size while a control is being dragged or motion plays, and
 * sharpens when things settle. Exports are always drawn in full elsewhere.
 *
 * Still pictures are drawn once per change; moving ones redraw every frame. Drawing stops
 * when the tab is hidden, and the picture is rebuilt if the graphics card drops the context.
 */
export function GradientCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const layout = useLayout()
  const layoutRef = useRef<Layout>(layout)
  const redrawRef = useRef<() => void>(() => {})
  const canvasSize = useHaloStore((s) => s.recipe.canvas)

  useEffect(() => {
    layoutRef.current = layout
    redrawRef.current()
  }, [layout])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let renderer: AuraRenderer | null = createAuraRenderer(canvas)
    let frame = 0
    let settle = 0
    let lastChange = -Infinity
    let displayWidth = 0
    // Where we are in the loop, in seconds. Advances only while playing and visible.
    let playhead = 0
    let lastTick = performance.now()

    const draw = () => {
      frame = 0
      clearTimeout(settle)
      if (!renderer || document.hidden) return
      const now = performance.now()
      const { recipe, phase, playing } = useHaloStore.getState()
      if (playing) playhead += (now - lastTick) / 1000
      lastTick = now

      const moving = recipe.motion.mode !== 'still' && playing && phase === null
      const at = phase ?? (playhead % recipe.motion.duration) / recipe.motion.duration
      const busy = moving || usePrefs.getState().adjusting || now - lastChange < SETTLE_MS
      const scale = previewScale({
        layout: layoutRef.current,
        artboardWidth: recipe.canvas.width,
        displayWidth,
        pixelRatio: window.devicePixelRatio || 1,
        busy,
      })
      const shown =
        scale === 1
          ? recipe
          : recipeAtSize(
              recipe,
              Math.max(1, Math.round(recipe.canvas.width * scale)),
              Math.max(1, Math.round(recipe.canvas.height * scale)),
            )
      renderer.draw(compileRecipe(shown, canvasBaseHex(recipe), at))
      canvas.setAttribute('data-render-scale', scale.toFixed(2))
      if (import.meta.env.DEV) {
        const debug = (window as unknown as { haloDebug?: { draws: number } }).haloDebug
        if (debug) debug.draws += 1
      }

      if (moving) frame = requestAnimationFrame(draw)
      else if (busy && scale < 1) settle = window.setTimeout(draw, SETTLE_MS + 20)
    }
    redrawRef.current = () => {
      cancelAnimationFrame(frame)
      draw()
    }
    if (import.meta.env.DEV) {
      ;(window as unknown as { haloDebug: { draws: number } }).haloDebug = { draws: 0 }
    }
    draw()

    const unsubscribe = useHaloStore.subscribe((state, previous) => {
      if (state.recipe !== previous.recipe) lastChange = performance.now()
      if (state.playing && !previous.playing) lastTick = performance.now()
      if (
        state.recipe !== previous.recipe ||
        state.phase !== previous.phase ||
        state.playing !== previous.playing
      ) {
        redrawRef.current()
      }
    })
    // A finger going down on, or lifting off, a slider changes the quality.
    const unsubscribePrefs = usePrefs.subscribe((state, previous) => {
      if (state.adjusting !== previous.adjusting) redrawRef.current()
    })
    // The picture's size on screen (it moves with the controls sheet).
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width
      if (Math.abs(width - displayWidth) < 1) return
      displayWidth = width
      redrawRef.current()
    })
    observer.observe(canvas)

    // Hidden tab: stop drawing. Back again: carry on from where the loop was.
    const onVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(frame)
        clearTimeout(settle)
      } else {
        lastTick = performance.now()
        redrawRef.current()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)

    // The graphics card can take the drawing surface away (a call, a memory squeeze). Let it,
    // and rebuild everything when it comes back.
    const onLost = (event: Event) => {
      event.preventDefault()
      cancelAnimationFrame(frame)
      clearTimeout(settle)
      renderer = null
    }
    const onRestored = () => {
      renderer = createAuraRenderer(canvas)
      redrawRef.current()
    }
    canvas.addEventListener('webglcontextlost', onLost)
    canvas.addEventListener('webglcontextrestored', onRestored)

    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(settle)
      unsubscribe()
      unsubscribePrefs()
      observer.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onRestored)
      renderer?.dispose()
    }
  }, [])

  // The shown size comes from CSS and the recipe's aspect ratio, not from the drawing
  // buffer, so drawing at a lower quality never changes the layout.
  const ratio = canvasSize.width / canvasSize.height
  return (
    <div className="halo-stage">
      <canvas
        ref={canvasRef}
        data-testid="halo-canvas"
        className="halo-artboard"
        style={{
          aspectRatio: `${canvasSize.width} / ${canvasSize.height}`,
          width: `min(100cqw, calc(100cqh * ${ratio.toFixed(5)}), ${canvasSize.width}px)`,
        }}
      />
    </div>
  )
}
