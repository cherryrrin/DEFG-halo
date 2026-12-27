// What the color boxes accept: hex and RGB. No CMYK, no color names.
// The color math itself lives in the engine.

export { hexToRgb, parseHex, rgbToHex } from '../../engine/hex'
import type { Rgb } from '../../engine/hex'
export type { Rgb }

/** Whole number from 0 to 255, or null if the text isn't a number. */
export function parseChannel(text: string): number | null {
  if (!/^\s*\d{1,3}\s*$/.test(text)) return null
  return Math.min(255, Number(text))
}

/** Hue 0-360, saturation and value 0-1: how the picker's square and hue strip see a color. */
export interface Hsv {
  h: number
  s: number
  v: number
}

export function rgbToHsv([r, g, b]: Rgb): Hsv {
  const [R, G, B] = [r / 255, g / 255, b / 255]
  const max = Math.max(R, G, B)
  const d = max - Math.min(R, G, B)
  let h = 0
  if (d !== 0) {
    if (max === R) h = ((G - B) / d) % 6
    else if (max === G) h = (B - R) / d + 2
    else h = (R - G) / d + 4
    h *= 60
    if (h < 0) h += 360
  }
  return { h, s: max === 0 ? 0 : d / max, v: max }
}

export function hsvToRgb({ h, s, v }: Hsv): Rgb {
  const c = v * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = v - c
  const [r, g, b] =
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x]
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255]
}

/** The ways a color can be written in the picker. Screen colors only. */
export type ColorFormat = 'hex' | 'rgb' | 'hsl'

/** Hue 0-360, saturation and lightness 0-100 (as people write HSL). */
export interface Hsl {
  h: number
  s: number
  l: number
}

export function rgbToHsl([r, g, b]: Rgb): Hsl {
  const [R, G, B] = [r / 255, g / 255, b / 255]
  const max = Math.max(R, G, B)
  const min = Math.min(R, G, B)
  const l = (max + min) / 2
  const d = max - min
  const { h } = rgbToHsv([r, g, b])
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
  return { h, s: s * 100, l: l * 100 }
}

export function hslToRgb({ h, s, l }: Hsl): Rgb {
  const S = s / 100
  const L = l / 100
  const v = L + S * Math.min(L, 1 - L)
  return hsvToRgb({ h, s: v === 0 ? 0 : 2 * (1 - L / v), v })
}

/** A whole number within [min, max], or null if the text isn't one. */
export function parseNumber(text: string, min: number, max: number): number | null {
  if (!/^\s*\d{1,3}\s*$/.test(text)) return null
  const n = Number(text)
  return n >= min && n <= max ? n : null
}
