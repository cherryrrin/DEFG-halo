import { useEffect, useRef } from 'react'
import { compileRecipe } from '../engine/compile'
import { createAuraRenderer } from '../engine/renderer'
import type { Recipe } from '../engine/recipe'
import { canvasBaseHex, useHaloStore } from './store'

/** Where we are in the loop (0 to 1) according to the clock. The clock lives here, in the interface. */
function clockPhase(recipe: Recipe): number {
  const seconds = performance.now() / 1000
  return (seconds % recipe.motion.duration) / recipe.motion.duration
}

/**
 * The artboard. Its pixel size comes from the recipe, never from the window, so the same
 * recipe always draws the same picture. CSS only scales it to fit the space left of the panel.
 * Still pictures are drawn once per change; moving ones redraw every frame.
 */
export function GradientCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const renderer = createAuraRenderer(canvas)
    let frame = 0

    const draw = () => {
      const { recipe, phase } = useHaloStore.getState()
      const at = phase ?? clockPhase(recipe)
      renderer.draw(compileRecipe(recipe, canvasBaseHex(recipe), at))
      if (recipe.motion.mode !== 'still' && phase === null) {
        frame = requestAnimationFrame(draw)
      }
    }
    draw()
    const unsubscribe = useHaloStore.subscribe((state, previous) => {
      if (state.recipe !== previous.recipe || state.phase !== previous.phase) {
        cancelAnimationFrame(frame)
        draw()
      }
    })
    return () => {
      cancelAnimationFrame(frame)
      unsubscribe()
      renderer.dispose()
    }
  }, [])

  return (
    <div className="halo-stage">
      <canvas ref={canvasRef} data-testid="halo-canvas" className="halo-artboard" />
    </div>
  )
}
