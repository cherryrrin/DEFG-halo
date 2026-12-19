// What the color boxes accept: hex and RGB. No CMYK, no color names.
// The color math itself lives in the engine.

export { hexToRgb, parseHex, rgbToHex } from '../../engine/hex'
export type { Rgb } from '../../engine/hex'

/** Whole number from 0 to 255, or null if the text isn't a number. */
export function parseChannel(text: string): number | null {
  if (!/^\s*\d{1,3}\s*$/.test(text)) return null
  return Math.min(255, Number(text))
}
