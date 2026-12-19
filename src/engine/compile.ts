import { buildRamp } from './color'
import type { Rgb01 } from './color'
import { hexToRgb } from './hex'
import type { Recipe } from './recipe'
import { subSeed } from './seed'

// Turns a recipe into the flat numbers the shader needs. Pure: no graphics card, no
// randomness, no clock, so tests can check it and the same recipe always gives the same
// numbers. All lengths are in artboard pixels.

export interface AuraUniforms {
  resolution: [number, number]
  /** The canvas base color (from the brand file), 0 to 1. */
  base: Rgb01
  /** The palette blended in OKLCH, sampled evenly from the shape outward. */
  ramp: Rgb01[]
  center: [number, number]
  half: [number, number]
  radius: number
  /** Rotation as [cos, sin]. */
  rotation: [number, number]
  spread: number
  layers: number
  warpAmount: number
  warpScale: number
  warpSeed: number
  /** Unit vector pointing toward the light. */
  lightDir: [number, number]
  lightSoftness: number
  lightIntensity: number
  grainAmount: number
  grainSize: number
  grainSeed: number
  ditherSeed: number
}

export function compileRecipe(recipe: Recipe, baseHex: string): AuraUniforms {
  const { width, height } = recipe.canvas
  const side = Math.min(width, height)
  const { shape, light, grain } = recipe

  const [r, g, b] = hexToRgb(baseHex)

  const half: [number, number] = [(shape.width * side) / 2, (shape.height * side) / 2]
  const rotation = (shape.rotation * Math.PI) / 180
  const lightAngle = (light.angle * Math.PI) / 180

  return {
    resolution: [width, height],
    base: [r / 255, g / 255, b / 255],
    ramp: buildRamp(recipe.palette.stops),
    // The artboard's y axis points down; the shader's points up.
    center: [shape.x * width, (1 - shape.y) * height],
    half,
    radius: shape.roundness * Math.min(half[0], half[1]),
    rotation: [Math.cos(rotation), Math.sin(rotation)],
    spread: recipe.spread * side,
    layers: recipe.layers,
    warpAmount: recipe.warp * 0.25 * side,
    warpScale: 0.6 * side,
    warpSeed: subSeed(recipe.seed, 'warp'),
    lightDir: [Math.cos(lightAngle), Math.sin(lightAngle)],
    lightSoftness: light.softness,
    lightIntensity: light.intensity,
    grainAmount: grain.amount,
    grainSize: grain.size,
    grainSeed: subSeed(recipe.seed, 'grain'),
    ditherSeed: subSeed(recipe.seed, 'dither'),
  }
}
