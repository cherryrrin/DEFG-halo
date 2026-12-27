import type { BrandFile } from '../brands'
import type { Background } from '../engine/background'
import { createPalette } from '../engine/palette'
import {
  clampRecipe,
  createDefaultRecipe,
  createShape,
  type MotionMode,
  type Recipe,
  type ShapeLayer,
  type ShapeType,
} from '../engine/recipe'

// Starting looks: finished recipes a person can start from. Each look names its colors as
// brand tokens ("red/700", "foundation/white"), never hex, so the colors always come from the
// brand file (Figma export) and follow it when it changes. Everything else is plain recipe data.

export interface LookShape {
  type: ShapeType
  patch: Partial<ShapeLayer>
}

export type LookBackground =
  'dark' | 'light' | { solid: string } | { gradient: [string, string]; angle: number }

export interface LookDefinition {
  id: string
  name: string
  /** The page behind the glow: the brand's Dark or Light page color, or tokens for another. */
  background: LookBackground
  /** Palette, from the center of a shape out to its edge: "scale/step" or "foundation/name". */
  colors: string[]
  shapes: LookShape[]
  layers: number
  warp: number
  seed: number
  light: Recipe['light']
  grain: Recipe['grain']
  motion: { mode: MotionMode; duration: number; strength: number }
}

/** A brand token like "red/700" or "foundation/white" as its hex. Throws for a typo. */
export function resolveToken(brand: BrandFile, token: string): string {
  const [group, step] = token.split('/')
  const found =
    group === 'foundation' ? brand.foundation[step] : brand.scales[group]?.steps[step]
  if (!found) throw new Error(`The look uses "${token}", which the brand does not have.`)
  return found.hex
}

/** A look's background as recipe data, with colors taken from the brand. */
export function resolveBackground(brand: BrandFile, spec: LookBackground): Background {
  if (spec === 'dark' || spec === 'light') {
    return { kind: 'solid', color: brand.background[spec].hex }
  }
  if ('solid' in spec) return { kind: 'solid', color: resolveToken(brand, spec.solid) }
  return {
    kind: 'gradient',
    from: resolveToken(brand, spec.gradient[0]),
    to: resolveToken(brand, spec.gradient[1]),
    angle: spec.angle,
  }
}

/** The full recipe for a look, with its colors taken from the brand. */
export function buildLook(brand: BrandFile, look: LookDefinition): Recipe {
  const palette = createPalette(
    look.name,
    look.colors.map((token) => resolveToken(brand, token)),
  )
  const base = createDefaultRecipe(palette)
  return clampRecipe({
    ...base,
    seed: look.seed,
    background: resolveBackground(brand, look.background),
    shapes: look.shapes.map((s) => createShape(s.type, s.patch)),
    layers: look.layers,
    warp: look.warp,
    light: look.light,
    grain: look.grain,
    motion: look.motion,
  })
}

const ORB = { width: 0.34, height: 0.34, roundness: 1 } as const

export const LOOKS: LookDefinition[] = [
  {
    id: 'red-orb',
    name: 'Red orb',
    background: 'dark',
    colors: ['red/200', 'red/500', 'red/700'],
    shapes: [{ type: 'box', patch: { ...ORB, spread: 0.55 } }],
    layers: 3,
    warp: 0.3,
    seed: 3,
    light: { angle: 135, softness: 0.5, intensity: 0.4 },
    grain: { amount: 0.25, size: 1.5 },
    motion: { mode: 'breathe', duration: 8, strength: 0.5 },
  },
  {
    id: 'eclipse',
    name: 'Eclipse',
    background: 'dark',
    colors: ['red/700', 'red/500', 'red/200'],
    shapes: [{ type: 'box', patch: { ...ORB, spread: 0.55 } }],
    layers: 3,
    warp: 0.3,
    seed: 3,
    light: { angle: 135, softness: 0.5, intensity: 0.4 },
    grain: { amount: 0.25, size: 1.5 },
    motion: { mode: 'breathe', duration: 8, strength: 0.5 },
  },
  {
    id: 'rose-light',
    name: 'Rose on light',
    background: 'light',
    colors: ['red/500', 'red/300', 'red/100'],
    shapes: [
      { type: 'ellipse', patch: { width: 0.7, height: 0.4, y: 0.5, spread: 0.6 } },
    ],
    layers: 3,
    warp: 0.35,
    seed: 11,
    light: { angle: 120, softness: 0.6, intensity: 0.2 },
    grain: { amount: 0.2, size: 1.5 },
    motion: { mode: 'drift', duration: 12, strength: 0.4 },
  },
  {
    id: 'iris-blue',
    name: 'Iris and blue',
    background: 'dark',
    colors: ['blue/700', 'iris/500', 'blue/200'],
    shapes: [
      {
        type: 'ellipse',
        patch: { width: 0.8, height: 0.5, rotation: -20, spread: 0.55 },
      },
    ],
    layers: 4,
    warp: 0.45,
    seed: 21,
    light: { angle: 160, softness: 0.6, intensity: 0.35 },
    grain: { amount: 0.25, size: 1.5 },
    motion: { mode: 'drift', duration: 12, strength: 0.5 },
  },
  {
    id: 'sunrise',
    name: 'Sunrise',
    background: 'light',
    colors: ['orange/500', 'orange/300', 'yellow/200'],
    shapes: [
      {
        type: 'box',
        patch: { width: 0.7, height: 0.7, roundness: 1, x: 0.5, y: 0.95, spread: 0.65 },
      },
    ],
    layers: 3,
    warp: 0.3,
    seed: 5,
    light: { angle: 90, softness: 0.6, intensity: 0.3 },
    grain: { amount: 0.2, size: 1.5 },
    motion: { mode: 'breathe', duration: 12, strength: 0.4 },
  },
  {
    id: 'soft-grey',
    name: 'Soft grey',
    background: 'light',
    colors: ['grey/500', 'grey/300', 'grey/100'],
    shapes: [
      {
        type: 'blob',
        patch: { size: 0.45, irregularity: 0.5, x: 0.5, y: 0.5, spread: 0.8 },
      },
    ],
    layers: 3,
    warp: 0.4,
    seed: 8,
    light: { angle: 135, softness: 0.7, intensity: 0.15 },
    grain: { amount: 0.25, size: 1.5 },
    motion: { mode: 'breathe', duration: 16, strength: 0.3 },
  },
  {
    id: 'ring-capsule',
    name: 'Ring and capsule',
    background: 'dark',
    colors: ['red/700', 'red/500', 'red/200'],
    shapes: [
      {
        type: 'ring',
        patch: { radius: 0.2, thickness: 0.035, y: 0.42, retention: 0.7, spread: 0.22 },
      },
      {
        type: 'capsule',
        patch: { length: 0.5, thickness: 0.05, y: 0.74, retention: 0.7, spread: 0.2 },
      },
    ],
    layers: 3,
    warp: 0.15,
    seed: 14,
    light: { angle: 135, softness: 0.5, intensity: 0.3 },
    grain: { amount: 0.25, size: 1.5 },
    motion: { mode: 'still', duration: 8, strength: 0.5 },
  },
  {
    id: 'two-orbs',
    name: 'Two orbs',
    background: 'dark',
    colors: ['red/500', 'iris/500'],
    shapes: [
      {
        type: 'box',
        patch: { ...ORB, x: 0.4, y: 0.5, spread: 0.45, fill: { mode: 'one', index: 0 } },
      },
      {
        type: 'box',
        patch: { ...ORB, x: 0.6, y: 0.5, spread: 0.45, fill: { mode: 'one', index: 1 } },
      },
    ],
    layers: 3,
    warp: 0.3,
    seed: 17,
    light: { angle: 135, softness: 0.5, intensity: 0.3 },
    grain: { amount: 0.25, size: 1.5 },
    motion: { mode: 'drift', duration: 12, strength: 0.5 },
  },
  {
    id: 'horizon',
    name: 'Horizon',
    background: 'dark',
    colors: ['blue/600', 'iris/500', 'iris/300'],
    shapes: [
      {
        type: 'capsule',
        patch: { length: 1.2, thickness: 0.05, y: 0.62, retention: 0.2, spread: 0.6 },
      },
    ],
    layers: 4,
    warp: 0.2,
    seed: 29,
    light: { angle: 90, softness: 0.6, intensity: 0.3 },
    grain: { amount: 0.25, size: 1.5 },
    motion: { mode: 'drift', duration: 16, strength: 0.4 },
  },
]
