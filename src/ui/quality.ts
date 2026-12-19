import type { Layout } from './layout'

// Preview quality. The artboard is always the recipe's size (say 1280 x 720), and exports
// always draw it in full. The live preview on screen can be drawn smaller to keep phones
// smooth, then displayed at the same size: only on phones, only as much as needed.

/** Most device pixels per screen pixel the preview is drawn at. Lower on phones. */
export const DENSITY_CAP: Record<Layout, number> = { mobile: 1.5, tablet: 2, desktop: 2 }

/** While dragging a control or playing motion on a phone, draw at this share of the above. */
export const MOVING_SHARE = 0.6

/** The smallest preview scale we ever use, so it never turns to mush. */
export const MIN_SCALE = 0.3

export interface QualityInput {
  layout: Layout
  /** The artboard's width in pixels (from the recipe). */
  artboardWidth: number
  /** How wide the canvas is shown on screen, in CSS pixels. 0 if unknown. */
  displayWidth: number
  /** The screen's device pixel ratio. */
  pixelRatio: number
  /** A finger is on a control, or motion is playing. */
  busy: boolean
}

/**
 * What share of the artboard's size to draw the preview at (1 = full). Tablets and desktops
 * always draw in full: they can, and tests and screenshots rely on it. A phone draws as many
 * pixels as its screen can show (with the density cap), and fewer while busy.
 */
export function previewScale(q: QualityInput): number {
  if (q.layout !== 'mobile' || q.displayWidth <= 0) return 1
  const density = Math.min(q.pixelRatio, DENSITY_CAP.mobile)
  const needed = (q.displayWidth * density) / q.artboardWidth
  const scale = q.busy ? needed * MOVING_SHARE : needed
  // Rounded up to steps of 5%, so the drawing buffer isn't resized on every pixel of a glide.
  return Math.min(1, Math.max(MIN_SCALE, Math.ceil(scale * 20) / 20))
}
