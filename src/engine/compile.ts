import type { Rgb01 } from './color'
import { bakeRamp } from './ramp'
import { bakeBackground } from './background'
import { hexToRgb } from './hex'
import type { Recipe } from './recipe'
import type { ShapeLayer, ShapeType } from './shapes'
import { seededRandom, subSeed } from './seed'

// Turns a recipe into the flat numbers the shader needs. Pure: no graphics card, no
// randomness, no clock, so tests can check it and the same recipe always gives the same
// numbers. All lengths are in artboard pixels.

/** One shape, ready for the shader. All lengths are in artboard pixels. */
export interface ShapeUniforms {
  /** 0 box, 1 ellipse, 2 capsule, 3 ring, 4 arc, 5 polygon, 6 blob. */
  type: number
  center: [number, number]
  /** Rotation as [cos, sin]. */
  rotation: [number, number]
  /** Type-specific sizes (see the notes in the shader). */
  params: [number, number, number, number]
  /** [reference size, ...type-specific extras]. */
  extra: [number, number, number, number]
  /** 0 = round glow, 1 = glow keeps the shape. */
  retention: number
  spread: number
  opacity: number
  /**
   * The shape's glow colors from the core to the outer fade, baked into RAMP_SAMPLES samples
   * of [L, a, b, alpha] (OKLab, straight alpha).
   */
  ramp: Float32Array
}

export interface AuraUniforms {
  resolution: [number, number]
  /** The background color (a solid's color, or a gradient's first color), 0 to 1. */
  base: Rgb01
  background: {
    gradient: boolean
    /** Unit vector the gradient runs along (artboard y points up here). */
    dir: [number, number]
    /** How far the gradient runs across the artboard, in pixels. */
    extent: number
    /** Gradient only: the baked colors, like a shape's ramp. Empty for a solid. */
    ramp: Float32Array
  }
  shapes: ShapeUniforms[]
  /** The middle of all the shapes, and how far the light's ramp reaches. */
  lightCenter: [number, number]
  lightReach: number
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

const TYPE_CODES: Record<ShapeType, number> = {
  box: 0,
  ellipse: 1,
  capsule: 2,
  ring: 3,
  arc: 4,
  polygon: 5,
  blob: 6,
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
/**
 * One shape's numbers. `scale` is the Breathe size change; sizes are fractions of `side`.
 * The extent is how far the shape reaches from its center (used to place the light).
 */
function compileShape(
  shape: ShapeLayer,
  index: number,
  seed: number,
  side: number,
  scale: number,
): {
  type: number
  params: ShapeUniforms['params']
  extra: ShapeUniforms['extra']
  extent: number
} {
  const u = side * scale
  const type = TYPE_CODES[shape.type]
  switch (shape.type) {
    case 'box': {
      const hx = (shape.width * u) / 2
      const hy = (shape.height * u) / 2
      return {
        type,
        params: [hx, hy, shape.roundness * Math.min(hx, hy), 0],
        extra: [Math.sqrt(hx * hy), 0, 0, 0],
        extent: Math.max(hx, hy),
      }
    }
    case 'ellipse': {
      const hx = (shape.width * u) / 2
      const hy = (shape.height * u) / 2
      return {
        type,
        params: [hx, hy, 0, 0],
        extra: [Math.sqrt(hx * hy), 0, 0, 0],
        extent: Math.max(hx, hy),
      }
    }
    case 'capsule': {
      const length = shape.length * u
      const thickness = Math.min(shape.thickness * u, length)
      const straight = Math.max((length - thickness) / 2, 0)
      const r = thickness / 2
      return {
        type,
        params: [straight, r, 0, 0],
        extra: [Math.sqrt((straight + r) * r), 0, 0, 0],
        extent: straight + r,
      }
    }
    case 'ring': {
      const radius = shape.radius * u
      const r = (shape.thickness * u) / 2
      return {
        type,
        params: [radius, r, 0, 0],
        extra: [radius, 0, 0, 0],
        extent: radius + r,
      }
    }
    case 'arc': {
      const radius = shape.radius * u
      const r = (shape.thickness * u) / 2
      const half = (shape.sweep * Math.PI) / 360
      return {
        type,
        params: [radius, r, Math.sin(half), Math.cos(half)],
        extra: [radius, 0, 0, 0],
        extent: radius + r,
      }
    }
    case 'polygon': {
      const radius = (shape.size * u) / 2
      const sides = Math.round(shape.sides)
      const apothem = Math.cos(Math.PI / sides)
      const rounding = shape.roundness * radius * apothem * 0.9
      return {
        type,
        params: [radius, rounding, sides, 0],
        extra: [radius, 0, 0, 0],
        extent: radius,
      }
    }
    case 'blob': {
      // Three lumps (2, 3 and 5 around the edge), their strength and angles chosen from
      // the recipe seed, so the same seed always grows the same blob.
      const random = seededRandom(subSeed(seed, `blob${index}`))
      const radius = (shape.size * u) / 2
      const lump = (weight: number) =>
        weight * shape.irregularity * (0.5 + 0.5 * random())
      const a2 = lump(0.3)
      const a3 = lump(0.22)
      const a5 = lump(0.12)
      const phases = [random() * TAU, random() * TAU, random() * TAU]
      return {
        type,
        params: [radius, a2, a3, a5],
        extra: [radius, phases[0], phases[1], phases[2]],
        extent: radius * (1 + a2 + a3 + a5),
      }
    }
  }
}

/**
 * Turn a recipe into shader numbers. `phase` is where we are in the loop, 0 up to 1. It is
 * the only thing that moves: the clock lives in the interface, never here. Phase 0 and
 * phase 1 are the same frame, so the loop is seamless. Ignored when motion is Still.
 */
export function compileRecipe(recipe: Recipe, phase: number = 0): AuraUniforms {
  const { width, height } = recipe.canvas
  const side = Math.min(width, height)
  const { light, grain } = recipe

  const bg = recipe.background
  const [r, g, b] = hexToRgb(bg.kind === 'solid' ? bg.color : bg.from)
  const bgAngle = bg.kind === 'gradient' ? (bg.angle * Math.PI) / 180 : 0

  // Motion: everything below is periodic in the loop phase, and scaled by the strength.
  // Breathe swells and settles in place. Drift travels: the shapes wander along a
  // figure-eight, sway, and their wobbly outlines flow. At phase 0 Drift sits exactly
  // where the Still picture is. Each shape moves a little out of step with the others.
  const { mode } = recipe.motion
  const strength = mode === 'still' ? 0 : recipe.motion.strength
  const loop = mode === 'still' ? 0 : phase - Math.floor(phase)
  const theta = TAU * easeLoop(loop)
  const drift = mode === 'drift' ? strength : 0
  const breatheFor = (i: number) =>
    mode === 'breathe' ? breatheWave(loop + i * 0.13) * strength : 0
  // How far the wobble pattern slides, in pattern cells (one cell = warpScale).
  const shift: [number, number] = [
    (Math.cos(theta) - 1) * 0.9 * drift,
    Math.sin(theta) * 0.9 * drift,
  ]
  const lightWobble = 40 * drift * Math.sin(theta)
  const lightAngle = ((light.angle + lightWobble) * Math.PI) / 180

  const stops = recipe.palette.stops

  let reach = 0
  const compiled = recipe.shapes.map((shape, i) => {
    const breathe = breatheFor(i)
    const sizeScale = 1 + 0.28 * breathe
    const spreadScale = 1 + 0.45 * breathe
    const t = theta + i * 2.1
    const moveX = Math.sin(t) * 0.22 * drift * side
    const moveY = Math.sin(2 * t) * 0.1 * drift * side
    const sway = 14 * drift * Math.sin(t)
    const rotation = ((shape.rotation + sway) * Math.PI) / 180
    const parts = compileShape(shape, i, recipe.seed, side, sizeScale)
    const spread = shape.spread * side * spreadScale
    const center: [number, number] = [
      shape.x * width + moveX,
      (1 - shape.y) * height - moveY,
    ]
    return {
      parts,
      spread,
      center,
      uniforms: {
        type: parts.type,
        // The artboard's y axis points down; the shader's points up.
        center,
        rotation: [Math.cos(rotation), Math.sin(rotation)],
        params: parts.params,
        extra: parts.extra,
        retention: shape.retention,
        spread,
        opacity: shape.opacity,
        ramp: bakeRamp(shape.ramp, stops),
      } satisfies ShapeUniforms,
    }
  })

  // The light is measured across the whole group of shapes.
  const lightCenter: [number, number] = [
    compiled.reduce((s, c) => s + c.center[0], 0) / compiled.length,
    compiled.reduce((s, c) => s + c.center[1], 0) / compiled.length,
  ]
  for (const c of compiled) {
    const away = Math.hypot(c.center[0] - lightCenter[0], c.center[1] - lightCenter[1])
    reach = Math.max(reach, away + c.parts.extent + 0.5 * c.spread)
  }
  const breatheLight = mode === 'breathe' ? breatheWave(loop) * strength : 0

  return {
    resolution: [width, height],
    base: [r / 255, g / 255, b / 255],
    background: {
      gradient: bg.kind === 'gradient',
      dir: [Math.sin(bgAngle) || 0, Math.cos(bgAngle) || 0],
      extent: Math.max(
        1e-6,
        Math.abs(width * Math.sin(bgAngle)) + Math.abs(height * Math.cos(bgAngle)),
      ),
      ramp: bakeBackground(bg),
    },
    shapes: compiled.map((c) => c.uniforms),
    lightCenter,
    lightReach: reach,
    layers: recipe.layers,
    warpAmount: recipe.warp * 0.25 * side,
    warpScale: 0.6 * side,
    warpSeed: subSeed(recipe.seed, 'warp'),
    // `|| 0` turns a negative zero into plain zero, so "no motion" compares equal to Still.
    warpShift: [shift[0] * 0.6 * side || 0, shift[1] * 0.6 * side || 0],
    lightDir: [Math.cos(lightAngle), Math.sin(lightAngle)],
    lightSoftness: light.softness,
    lightIntensity: light.intensity * (1 + 0.5 * breatheLight),
    grainAmount: grain.amount,
    grainSize: grain.size,
    grainSeed: subSeed(recipe.seed, 'grain'),
    ditherSeed: subSeed(recipe.seed, 'dither'),
  }
}
