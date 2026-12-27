import { converter } from 'culori'
import { brands, defaultBrandId } from '../brands'
import { bakeRamp, createRampStop, type Ramp } from './ramp'
import { parseHex } from './hex'
import type { CanvasBase } from './palette'

// The picture's background: one solid color, or a two-color gradient with an angle. It is
// part of the recipe, so it travels in the share link, the recipe file, PNG and video.
// Colors are hex (screen colors only). The default Light and Dark backgrounds come from the
// brand file (Figma Surface/page), never from a number typed here.

export type Background =
  | { kind: 'solid'; color: string }
  | {
      kind: 'gradient'
      from: string
      to: string
      /** Degrees, like CSS: 0 = fades toward the top, 90 = toward the right, 180 = down. */
      angle: number
    }

export const GRADIENT_ANGLE_RANGE = [0, 360] as const
export const DEFAULT_GRADIENT_ANGLE = 180

const brand = brands[defaultBrandId]

/** The brand's Light and Dark page colors: what the old "Dark / Light canvas" setting meant. */
export const BRAND_BACKGROUNDS: Record<CanvasBase, string> = {
  dark: brand.background.dark.hex,
  light: brand.background.light.hex,
}

/** The background an old recipe's "dark" or "light" setting stands for. */
export function backgroundFromBase(base: CanvasBase): Background {
  return { kind: 'solid', color: BRAND_BACKGROUNDS[base] }
}

/** Valid hex colors and a sane angle; anything broken falls back to the dark background. */
export function cleanBackground(input: unknown): Background {
  const bg = (input ?? {}) as Partial<Record<string, unknown>>
  const hex = (v: unknown, fallback: string) =>
    (typeof v === 'string' ? parseHex(v) : null) ?? fallback
  if (bg.kind === 'gradient') {
    const angle = typeof bg.angle === 'number' && Number.isFinite(bg.angle) ? bg.angle : 0
    return {
      kind: 'gradient',
      from: hex(bg.from, BRAND_BACKGROUNDS.dark),
      to: hex(bg.to, BRAND_BACKGROUNDS.light),
      angle: Math.min(GRADIENT_ANGLE_RANGE[1], Math.max(GRADIENT_ANGLE_RANGE[0], angle)),
    }
  }
  return { kind: 'solid', color: hex(bg.color, BRAND_BACKGROUNDS.dark) }
}

export function backgroundColors(bg: Background): string[] {
  return bg.kind === 'solid' ? [bg.color] : [bg.from, bg.to]
}

const toOklab = converter('oklab')
const toOklch = converter('oklch')

/** Perceived lightness (OKLCH L, 0 to 1) of a hex color. */
export function lightnessOf(hex: string): number {
  return toOklch(hex)?.l ?? 0
}

/** Whether glow colors should be picked for a dark page (true) or a light one. */
export function backgroundIsDark(bg: Background): boolean {
  const colors = backgroundColors(bg)
  return colors.reduce((sum, c) => sum + lightnessOf(c), 0) / colors.length < 0.6
}

/** The gradient as a two-stop ramp, so it is mixed in OKLCH like every other gradient. */
export function gradientRamp(from: string, to: string): Ramp {
  return {
    space: 'oklch',
    stops: [
      createRampStop({ position: 0, color: from }),
      createRampStop({ position: 1, color: to }),
    ],
  }
}

/** 256 samples of [L, a, b, 1] for the shader. */
export function bakeBackground(bg: Background): Float32Array {
  return bg.kind === 'gradient'
    ? bakeRamp(gradientRamp(bg.from, bg.to), [])
    : new Float32Array(0)
}

/** The OKLab distance under which two colors are "almost the same". */
export const LOW_CONTRAST = 0.1

/**
 * True when the glow would barely show: most of the visible glow colors sit within
 * LOW_CONTRAST of the background (checked against each end of a gradient).
 * `glow` holds baked ramps ([L, a, b, alpha] per sample, see bakeRamp).
 */
export function hasLowContrast(bg: Background, glow: Float32Array[]): boolean {
  const samples: [number, number, number][] = []
  for (const ramp of glow) {
    for (let i = 0; i < ramp.length; i += 4) {
      if (ramp[i + 3] > 0.3) samples.push([ramp[i], ramp[i + 1], ramp[i + 2]])
    }
  }
  if (samples.length === 0) return false
  return backgroundColors(bg).some((hex) => {
    const lab = toOklab(hex)
    if (!lab) return false
    const close = samples.filter(
      ([l, a, b]) => Math.hypot(l - lab.l, a - lab.a, b - lab.b) < LOW_CONTRAST,
    )
    return close.length / samples.length >= 0.6
  })
}
