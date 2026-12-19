import { useEffect, useRef } from 'react'
import { createPlaceholderRenderer } from '../engine/placeholder'
import { useHaloStore } from './store'

/** A canvas that fills the window and draws the placeholder animated gradient. */
export function GradientCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const renderer = createPlaceholderRenderer(canvas)

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      renderer.resize(
        Math.max(1, Math.round(canvas.clientWidth * ratio)),
        Math.max(1, Math.round(canvas.clientHeight * ratio)),
      )
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)

    // Time advances by (real time x speed), so moving the slider changes the pace
    // smoothly instead of making the picture jump.
    let animationTime = 0
    let last = performance.now()
    let frame = 0
    const tick = (now: number) => {
      animationTime += ((now - last) / 1000) * useHaloStore.getState().speed
      last = now
      renderer.draw(animationTime)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      renderer.dispose()
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      data-testid="halo-canvas"
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
        display: 'block',
      }}
    />
  )
}
