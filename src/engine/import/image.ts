import { extractPalette } from './cluster'
import type { ImportedColor } from './types'

/** How big the picture is scaled down to before reading colors. */
export const ANALYSIS_SIDE = 96

const MAX_IMAGE_BYTES = 40 * 1024 * 1024

/**
 * Read a JPG, PNG or WebP in the browser, scale it down and find its main colors.
 * The picture is never sent anywhere and is not kept: only the colors come out.
 */
export async function importImage(
  blob: Blob,
  name: string,
  options: { max?: number; min?: number } = {},
): Promise<ImportedColor[]> {
  if (blob.size > MAX_IMAGE_BYTES) throw new Error(`${name} is too big (over 40 MB).`)
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(blob)
  } catch {
    throw new Error(`${name} could not be read as a picture.`)
  }
  const scale = Math.min(1, ANALYSIS_SIDE / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Could not read the picture here.')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const { data } = ctx.getImageData(0, 0, width, height)
  return extractPalette(data, options).map((swatch) => ({
    hex: swatch.hex,
    path: [],
    mode: null,
    source: name,
    weight: swatch.weight,
  }))
}
