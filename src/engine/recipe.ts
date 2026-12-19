import { PALETTE_VERSION, validatePalette } from './palette'
import type { CanvasBase, Palette } from './palette'

// The recipe is the whole picture: shape, colors, light, texture, seed. It is plain data
// (serializable), and the renderer is a pure function of it.

export const RECIPE_VERSION = 1

export interface Shape {
  /** Center, 0 to 1 across the artboard. */
  x: number
  y: number
  /** Sizes are fractions of the artboard's shorter side. */
  width: number
  height: number
  /** 0 = sharp corners, 1 = fully round (a circle when width equals height). */
  roundness: number
  /** Degrees. */
  rotation: number
  /**
   * How well the glow keeps the shape as it fades. 0 = the glow rounds off into a blob,
   * 1 = its contours stay scaled copies of the shape (same proportions and corners).
   */
  retention: number
}

export interface Light {
  /** Degrees: the direction the light comes from (0 = right, 90 = top). */
  angle: number
  /** 0 = a narrow highlight, 1 = a wide wash. */
  softness: number
  /** 0 = off. */
  intensity: number
}

export interface Grain {
  /** 0 = none. */
  amount: number
  /** Size of one speck, in artboard pixels. */
  size: number
}

/** Background formats. Pixel sizes are the artboard (and later export) size. */
export const CANVAS_PRESETS = {
  hero: { label: '16:9 hero', width: 1280, height: 720 },
  story: { label: '9:16 story', width: 720, height: 1280 },
  square: { label: '1:1 square', width: 1000, height: 1000 },
  banner: { label: 'Wide banner (4:1)', width: 1600, height: 400 },
} as const

export type CanvasPresetId = keyof typeof CANVAS_PRESETS

export interface Canvas {
  /** Which format this is, or 'custom' for any other size. */
  preset: CanvasPresetId | 'custom'
  width: number
  height: number
}

export function canvasFor(id: CanvasPresetId): Canvas {
  const { width, height } = CANVAS_PRESETS[id]
  return { preset: id, width, height }
}

function presetForSize(width: number, height: number): Canvas['preset'] {
  const found = (Object.keys(CANVAS_PRESETS) as CanvasPresetId[]).find(
    (id) => CANVAS_PRESETS[id].width === width && CANVAS_PRESETS[id].height === height,
  )
  return found ?? 'custom'
}

export type MotionMode = 'still' | 'breathe' | 'drift'

export const MOTION_MODES: { id: MotionMode; label: string }[] = [
  { id: 'still', label: 'Still' },
  { id: 'breathe', label: 'Breathe' },
  { id: 'drift', label: 'Drift' },
]

/** Loop lengths offered in the interface, in seconds. */
export const LOOP_DURATIONS = [4, 6, 8, 12, 16] as const

export interface Motion {
  mode: MotionMode
  /** Seconds for one full loop. The last frame leads seamlessly into the first. */
  duration: number
  /** 0 = no movement, 1 = big movement. */
  strength: number
}

/** Used for new recipes and for recipes saved before strength existed. */
export const DEFAULT_MOTION_STRENGTH = 0.6

export interface Recipe {
  version: typeof RECIPE_VERSION
  seed: number
  canvas: Canvas
  canvasBase: CanvasBase
  palette: Palette
  shape: Shape
  /** How far the glow reaches past the shape, as a fraction of the shorter side. */
  spread: number
  /** Stacked halos: 1 = just the glow, more = wider, fainter rings of it. */
  layers: number
  /** 0 to 1: how much the edges wobble. */
  warp: number
  light: Light
  grain: Grain
  motion: Motion
}

/** Circle and rectangle are presets of the one shape: they only set sliders. */
export const SHAPE_PRESETS = {
  circle: { width: 0.4, height: 0.4, roundness: 1, rotation: 0 },
  rectangle: { width: 0.6, height: 0.4, roundness: 0, rotation: 0 },
} as const satisfies Record<string, Partial<Shape>>

export type ShapePresetId = keyof typeof SHAPE_PRESETS

export function applyShapePreset(shape: Shape, id: ShapePresetId): Shape {
  return { ...shape, ...SHAPE_PRESETS[id] }
}

/** Slider limits, shared by the interface and by validation. */
export const LIMITS = {
  seed: [0, 999999],
  x: [0, 1],
  y: [0, 1],
  width: [0.05, 1.5],
  height: [0.05, 1.5],
  roundness: [0, 1],
  rotation: [-180, 180],
  retention: [0, 1],
  spread: [0.02, 1.5],
  layers: [1, 6],
  warp: [0, 1],
  lightAngle: [-180, 180],
  lightSoftness: [0, 1],
  lightIntensity: [0, 1],
  grainAmount: [0, 1],
  grainSize: [1, 8],
  canvasSide: [64, 4096],
  loopDuration: [2, 30],
  motionStrength: [0, 1],
} as const

function clamp(value: number, [min, max]: readonly [number, number]): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

/** Pull every number into its allowed range. Never changes a valid recipe. */
export function clampRecipe(recipe: Recipe): Recipe {
  const { shape, light, grain } = recipe
  return {
    ...recipe,
    seed: Math.round(clamp(recipe.seed, LIMITS.seed)),
    canvas: {
      preset: recipe.canvas.preset,
      width: Math.round(clamp(recipe.canvas.width, LIMITS.canvasSide)),
      height: Math.round(clamp(recipe.canvas.height, LIMITS.canvasSide)),
    },
    shape: {
      x: clamp(shape.x, LIMITS.x),
      y: clamp(shape.y, LIMITS.y),
      width: clamp(shape.width, LIMITS.width),
      height: clamp(shape.height, LIMITS.height),
      roundness: clamp(shape.roundness, LIMITS.roundness),
      rotation: clamp(shape.rotation, LIMITS.rotation),
      // Recipes saved before retention existed load as 0 (the old round glow).
      retention: clamp(shape.retention ?? 0, LIMITS.retention),
    },
    spread: clamp(recipe.spread, LIMITS.spread),
    layers: Math.round(clamp(recipe.layers, LIMITS.layers)),
    warp: clamp(recipe.warp, LIMITS.warp),
    light: {
      angle: clamp(light.angle, LIMITS.lightAngle),
      softness: clamp(light.softness, LIMITS.lightSoftness),
      intensity: clamp(light.intensity, LIMITS.lightIntensity),
    },
    grain: {
      amount: clamp(grain.amount, LIMITS.grainAmount),
      size: clamp(grain.size, LIMITS.grainSize),
    },
    motion: {
      mode: recipe.motion.mode,
      duration: clamp(recipe.motion.duration, LIMITS.loopDuration),
      strength: clamp(
        recipe.motion.strength ?? DEFAULT_MOTION_STRENGTH,
        LIMITS.motionStrength,
      ),
    },
  }
}

export function createDefaultRecipe(palette: Palette): Recipe {
  return {
    version: RECIPE_VERSION,
    seed: 1,
    canvas: canvasFor('hero'),
    canvasBase: 'dark',
    palette,
    shape: { x: 0.5, y: 0.5, retention: 0, ...SHAPE_PRESETS.circle },
    spread: 0.5,
    layers: 3,
    warp: 0.3,
    light: { angle: 135, softness: 0.5, intensity: 0.4 },
    grain: { amount: 0.25, size: 1.5 },
    motion: { mode: 'still', duration: 8, strength: DEFAULT_MOTION_STRENGTH },
  }
}

export class RecipeError extends Error {}

export function serializeRecipe(recipe: Recipe): string {
  return JSON.stringify(recipe, null, 2) + '\n'
}

/** Read a recipe from JSON text. Out-of-range numbers are pulled in; wrong shapes throw. */
export function parseRecipe(text: string): Recipe {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new RecipeError('This is not a recipe file (it is not valid JSON).')
  }
  const r = data as Partial<Recipe> | null
  if (!r || typeof r !== 'object' || r.version !== RECIPE_VERSION) {
    throw new RecipeError(`This recipe is not version ${RECIPE_VERSION}.`)
  }
  const numbers: unknown[] = [
    r.seed,
    r.canvas?.width,
    r.canvas?.height,
    r.shape?.x,
    r.shape?.y,
    r.shape?.width,
    r.shape?.height,
    r.shape?.roundness,
    r.shape?.rotation,
    r.spread,
    r.layers,
    r.warp,
    r.light?.angle,
    r.light?.softness,
    r.light?.intensity,
    r.grain?.amount,
    r.grain?.size,
  ]
  if (numbers.some((n) => typeof n !== 'number')) {
    throw new RecipeError('This recipe is missing some numbers.')
  }
  if (r.canvasBase !== 'dark' && r.canvasBase !== 'light') {
    throw new RecipeError('The canvas base must be "dark" or "light".')
  }
  const mode = r.motion?.mode ?? 'still'
  if (!MOTION_MODES.some((m) => m.id === mode)) {
    throw new RecipeError('Motion must be Still, Breathe or Drift.')
  }
  const width = r.canvas!.width
  const height = r.canvas!.height
  return clampRecipe({
    ...(r as Recipe),
    canvas: { preset: presetForSize(width, height), width, height },
    motion: {
      mode,
      duration: r.motion?.duration ?? 8,
      strength: r.motion?.strength ?? DEFAULT_MOTION_STRENGTH,
    },
    palette: validatePalette({ ...r.palette, version: PALETTE_VERSION }),
  })
}
