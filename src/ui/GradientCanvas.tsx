import { useEffect, useRef } from 'react'
import { compileRecipe } from '../engine/compile'
import { createAuraRenderer, type AuraRenderer } from '../engine/renderer'
import { canvasBaseHex, useHaloStore } from './store'

/**
 * The artboard. Its pixel size comes from the recipe, never from the window, so the same
 * recipe always draws the same picture. CSS only scales it to fit the space left of the panel.
 */
export function GradientCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rendererRef = useRef<AuraRenderer | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const renderer = createAuraRenderer(canvas)
    rendererRef.current = renderer

    const draw = () => {
      const recipe = useHaloStore.getState().recipe
      renderer.draw(compileRecipe(recipe, canvasBaseHex(recipe)))
    }
    draw()
    // Draw only when the recipe changes. There is no animation loop.
    const unsubscribe = useHaloStore.subscribe((state, previous) => {
      if (state.recipe !== previous.recipe) draw()
    })
    return () => {
      unsubscribe()
      renderer.dispose()
      rendererRef.current = null
    }
  }, [])

  return (
    <div className="halo-stage">
      <canvas ref={canvasRef} data-testid="halo-canvas" className="halo-artboard" />
    </div>
  )
}
