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
  /** 0 = round glow, 1 = glow keeps the shape. */
  retention: number
  /** Rotation as [cos, sin]. */
  rotation: [number, number]
  spread: number
  layers: number
  warpAmount: number
  warpScale: number
  warpSeed: number
  /** How far the wobble pattern has slid, in pixels (Drift). */
  warpShift: [number, number]
  /** Unit vector pointing toward the light. */
  lightDir: [number, number]
  lightSoftness: number
  lightIntensity: number
  grainAmount: number
  grainSize: number
  grainSeed: number
  ditherSeed: number
}

const TAU = Math.PI * 2

/**
 * Organic timing for a loop. `phase` runs 0 to 1; the result also runs 0 to 1 and joins up
 * at the ends (u(1) = u(0) + 1, same speed), but lingers a little and then hurries, like
 * breath rather than a metronome.
 */
export function easeLoop(phase: number): number {
  return phase + 0.08 * Math.sin(TAU * phase)
}

/** The breath: -1 (out) to 1 (in), with soft pauses at the top and bottom. */
export function breatheWave(phase: number): number {
  const w = -Math.cos(TAU * easeLoop(phase))
  return 1.5 * w - 0.5 * w * w * w
}

/**
 * Turn a recipe into shader numbers. `phase` is where we are in the loop, 0 up to 1. It is
 * the only thing that moves: the clock lives in the interface, never here. Phase 0 and
 * phase 1 are the same frame, so the loop is seamless. Ignored when motion is Still.
 */
export function compileRecipe(
  recipe: Recipe,
  baseHex: string,
  phase: number = 0,
): AuraUniforms {
  const { width, height } = recipe.canvas
  const side = Math.min(width, height)
  const { shape, light, grain } = recipe

  const [r, g, b] = hexToRgb(baseHex)

  // Motion: everything below is periodic in the loop phase.
  const loop = recipe.motion.mode === 'still' ? 0 : phase - Math.floor(phase)
  const theta = TAU * easeLoop(loop)
  const breathe = recipe.motion.mode === 'breathe' ? breatheWave(loop) : 0
  const drifting = recipe.motion.mode === 'drift'
  const sizeScale = 1 + 0.06 * breathe
  const spreadScale = 1 + 0.12 * breathe
  const shift: [number, number] = drifting
    ? [Math.cos(theta) * 0.35, Math.sin(theta) * 0.35]
    : [0, 0]
  const move: [number, number] = drifting
    ? [Math.cos(theta + 1) * 0.015 * side, Math.sin(2 * theta) * 0.01 * side]
    : [0, 0]
  const lightWobble = drifting ? 12 * Math.sin(theta) : 0

  const half: [number, number] = [
    (shape.width * side * sizeScale) / 2,
    (shape.height * side * sizeScale) / 2,
  ]
  const rotation = (shape.rotation * Math.PI) / 180
  const lightAngle = ((light.angle + lightWobble) * Math.PI) / 180

  return {
    resolution: [width, height],
    base: [r / 255, g / 255, b / 255],
    ramp: buildRamp(recipe.palette.stops),
    // The artboard's y axis points down; the shader's points up.
    center: [shape.x * width + move[0], (1 - shape.y) * height - move[1]],
    half,
    radius: shape.roundness * Math.min(half[0], half[1]),
    retention: shape.retention,
    rotation: [Math.cos(rotation), Math.sin(rotation)],
    spread: recipe.spread * side * spreadScale,
    layers: recipe.layers,
    warpAmount: recipe.warp * 0.25 * side,
    warpScale: 0.6 * side,
    warpSeed: subSeed(recipe.seed, 'warp'),
    warpShift: [shift[0] * 0.6 * side, shift[1] * 0.6 * side],
    lightDir: [Math.cos(lightAngle), Math.sin(lightAngle)],
    lightSoftness: light.softness,
    lightIntensity: light.intensity * (1 + 0.2 * breathe),
    grainAmount: grain.amount,
    grainSize: grain.size,
    grainSeed: subSeed(recipe.seed, 'grain'),
    ditherSeed: subSeed(recipe.seed, 'dither'),
  }
}
