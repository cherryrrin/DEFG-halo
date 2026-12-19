import { clampChroma, converter, formatHex, interpolate } from 'culori'
import { parseHex } from './hex'

// Gradient color math. Everything here is blended in OKLCH with culori, so gradients stay
// smooth and don't go muddy. Pure functions: same input, same output, no randomness.

export const MIN_STOPS = 2
export const MAX_STOPS = 4

/** How many colors the shader gets to look up along the gradient. */
export const RAMP_SAMPLES = 16

/** A color as three numbers from 0 to 1, ready for the shader. */
export type Rgb01 = [number, number, number]

const toOklch = converter('oklch')
const toRgb = converter('rgb')

const clamp01 = (value: number) => Math.min(1, Math.max(0, value))
const round4 = (value: number) => Math.round(value * 10000) / 10000

function oklchOf(hex: string) {
  const parsed = parseHex(hex)
  if (!parsed) throw new Error(`"${hex}" is not a hex color.`)
  const color = toOklch(parsed)
  if (!color) throw new Error(`"${hex}" could not be read as a color.`)
  return color
}

/**
 * Blend the stops, spaced evenly, in OKLCH and sample the result `samples` times.
 * Colors the screen can't show are pulled back to the nearest ones it can, keeping
 * their lightness and hue.
 */
export function buildRamp(stops: string[], samples: number = RAMP_SAMPLES): Rgb01[] {
  if (stops.length < MIN_STOPS || stops.length > MAX_STOPS) {
    throw new Error(
      `A gradient needs ${MIN_STOPS} to ${MAX_STOPS} colors, not ${stops.length}.`,
    )
  }
  const normalized = stops.map((stop) => {
    const hex = parseHex(stop)
    if (!hex) throw new Error(`"${stop}" is not a hex color.`)
    return hex
  })
  const blend = interpolate(normalized, 'oklch')
  return Array.from({ length: samples }, (_, i) => {
    const color = clampChroma(blend(i / (samples - 1)), 'oklch')
    const { r, g, b } = toRgb(color)
    return [round4(clamp01(r)), round4(clamp01(g)), round4(clamp01(b))] as Rgb01
  })
}

export interface DeriveAmounts {
  /** 0 to 1: how far the glow moves toward white. */
  lighter: number
  /** 0 to 1: how far the edge moves toward black. */
  deeper: number
}

export const DEFAULT_DERIVE: DeriveAmounts = { lighter: 0.5, deeper: 0.5 }

function hexFromOklch(l: number, c: number, h: number | undefined): string {
  const color = clampChroma(
    { mode: 'oklch', l, c, ...(h === undefined ? {} : { h }) },
    'oklch',
  )
  return formatHex(color).toUpperCase()
}

/**
 * From one chosen color, make three stops: a deeper edge, the color itself, and a lighter
 * glow. Hue stays the same; the glow also softens in chroma so it reads as light, not as
 * a paler paint.
 */
export function deriveStops(
  hex: string,
  amounts: DeriveAmounts = DEFAULT_DERIVE,
): [edge: string, color: string, glow: string] {
  const chosen = parseHex(hex)
  if (!chosen) throw new Error(`"${hex}" is not a hex color.`)
  const lighter = clamp01(amounts.lighter)
  const deeper = clamp01(amounts.deeper)
  const { l, c = 0, h } = oklchOf(chosen)

  const edge = hexFromOklch(l * (1 - 0.6 * deeper), c * (1 - 0.15 * deeper), h)
  const glow = hexFromOklch(l + (1 - l) * lighter, c * (1 - 0.45 * lighter), h)
  return [edge, chosen, glow]
}

/** Lightness in OKLCH, 0 (black) to 1 (white). Handy for tests and previews. */
export function lightnessOf(hex: string): number {
  return oklchOf(hex).l
}
