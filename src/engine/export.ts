import { compileRecipe } from './compile'
import { createAuraRenderer } from './renderer'
import type { Recipe } from './recipe'

// Exporting: the same picture at any size. Sizes in a recipe are proportions, so a bigger
// export is the same image drawn finer. Huge images are drawn in tiles and stitched.

/** Biggest side we offer, so the stitched image fits the browser's canvas limits. */
export const MAX_EXPORT_SIDE = 10240

/** Tile side for big exports. */
export const TILE_SIDE = 2048

/** Long-side sizes offered for images, in pixels. */
export const IMAGE_SIZES = [1280, 1920, 2560, 3840, 5120, 7680, 10240] as const

/** Long-side sizes offered for video, in pixels. */
export const VIDEO_SIZES = [640, 1280, 1920] as const

export function exportSize(
  canvas: { width: number; height: number },
  longSide: number,
): { width: number; height: number } {
  const scale = longSide / Math.max(canvas.width, canvas.height)
  return {
    width: Math.max(1, Math.round(canvas.width * scale)),
    height: Math.max(1, Math.round(canvas.height * scale)),
  }
}

/** The recipe redrawn at another size: same picture, with grain scaled to match. */
export function recipeAtSize(recipe: Recipe, width: number, height: number): Recipe {
  const factor = width / recipe.canvas.width
  return {
    ...recipe,
    canvas: { ...recipe.canvas, width, height },
    grain: { ...recipe.grain, size: recipe.grain.size * factor },
  }
}

export interface Tile {
  /** From the left, in pixels. */
  x: number
  /** From the bottom, in pixels (the way the shader counts). */
  y: number
  width: number
  height: number
}

/** Cut a width x height picture into tiles of at most `side` pixels. No gaps, no overlap. */
export function planTiles(width: number, height: number, side: number): Tile[] {
  const tiles: Tile[] = []
  for (let y = 0; y < height; y += side) {
    for (let x = 0; x < width; x += side) {
      tiles.push({
        x,
        y,
        width: Math.min(side, width - x),
        height: Math.min(side, height - y),
      })
    }
  }
  return tiles
}

export interface RenderOptions {
  /** Loop position for moving recipes. Default 0. */
  phase?: number
  /** Override the tile side (tests use small tiles). */
  tileSide?: number
  onProgress?: (done: number, total: number) => void
}

/** Draw the recipe at width x height into a fresh canvas, tiling when it is big. */
export async function renderToCanvas(
  recipe: Recipe,
  baseHex: string,
  width: number,
  height: number,
  options: RenderOptions = {},
): Promise<HTMLCanvasElement> {
  const scaled = recipeAtSize(recipe, width, height)
  const uniforms = compileRecipe(scaled, baseHex, options.phase ?? 0)
  const gl = document.createElement('canvas')
  const renderer = createAuraRenderer(gl)
  try {
    const side = Math.min(options.tileSide ?? TILE_SIDE, renderer.maxSize)
    const out = document.createElement('canvas')
    out.width = width
    out.height = height
    const ctx = out.getContext('2d')
    if (!ctx) throw new Error('Could not make an image to draw into.')
    const tiles = planTiles(width, height, side)
    for (const [i, tile] of tiles.entries()) {
      renderer.drawRegion(uniforms, tile.x, tile.y, tile.width, tile.height)
      // Tiles are counted from the bottom; the image is counted from the top.
      ctx.drawImage(gl, tile.x, height - tile.y - tile.height)
      options.onProgress?.(i + 1, tiles.length)
      // Let the page breathe between tiles.
      if (tiles.length > 1) await new Promise((r) => setTimeout(r))
    }
    return out
  } finally {
    renderer.dispose()
  }
}

export async function renderPng(
  recipe: Recipe,
  baseHex: string,
  width: number,
  height: number,
  options: RenderOptions = {},
): Promise<Blob> {
  const canvas = await renderToCanvas(recipe, baseHex, width, height, options)
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not save the image.'))),
      'image/png',
    ),
  )
}

/** Record one seamless loop as WebM. Plays out in real time, one loop long. */
export async function recordLoopWebm(
  recipe: Recipe,
  baseHex: string,
  width: number,
  height: number,
  options: { fps?: number; onProgress?: (fraction: number) => void } = {},
): Promise<Blob> {
  if (recipe.motion.mode === 'still') {
    throw new Error('Pick Breathe or Drift to record a loop.')
  }
  if (typeof MediaRecorder === 'undefined') {
    throw new Error("This browser can't record video.")
  }
  const fps = options.fps ?? 30
  const seconds = recipe.motion.duration
  const frames = Math.round(seconds * fps)
  const scaled = recipeAtSize(recipe, width, height)

  const canvas = document.createElement('canvas')
  const renderer = createAuraRenderer(canvas)
  const draw = (frame: number) =>
    renderer.draw(compileRecipe(scaled, baseHex, frame / frames))

  draw(0)
  const stream = canvas.captureStream(0)
  const track = stream.getVideoTracks()[0] as MediaStreamTrack & {
    requestFrame?: () => void
  }
  const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(
    (t) => MediaRecorder.isTypeSupported(t),
  )
  if (!type) throw new Error("This browser can't make WebM video.")
  const recorder = new MediaRecorder(stream, {
    mimeType: type,
    videoBitsPerSecond: 12_000_000,
  })
  const chunks: Blob[] = []
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data)
  }
  const stopped = new Promise<void>((resolve) => (recorder.onstop = () => resolve()))
  recorder.start()

  try {
    // Frame i is drawn at i/fps seconds, positions 0 .. (frames-1)/frames: the last frame
    // is one step before the first, so the video loops without a repeated frame.
    const start = performance.now()
    let drawn = -1
    while (drawn < frames - 1) {
      const due = Math.min(
        frames - 1,
        Math.floor(((performance.now() - start) / 1000) * fps),
      )
      if (due > drawn) {
        drawn = due
        draw(drawn)
        track.requestFrame?.()
        options.onProgress?.((drawn + 1) / frames)
      }
      await new Promise((r) => setTimeout(r, 4))
    }
    // Hold the last frame for one frame's time so it is not cut short.
    await new Promise((r) => setTimeout(r, 1000 / fps))
  } finally {
    recorder.stop()
  }
  await stopped
  renderer.dispose()
  return new Blob(chunks, { type: 'video/webm' })
}
