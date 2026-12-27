import { DEFAULT_DERIVE, deriveStops } from './color'
import { PALETTE_VERSION, validatePalette } from './palette'
import { clampRamp, isPaletteRamp, rampFromLegacyColor, rampFromPalette } from './ramp'
import { backgroundFromBase, cleanBackground, type Background } from './background'
import type { Palette } from './palette'
import {
  applyFill,
  clampShape,
  createShape,
  MAX_SHAPES,
  shapeFromLegacy,
  type ShapeFill,
  type ShapeLayer,
} from './shapes'

export * from './shapes'

// The recipe is the whole picture: shape, colors, light, texture, seed. It is plain data
// (serializable), and the renderer is a pure function of it.

export const RECIPE_VERSION = 1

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
  /** The page behind the glow: a solid color or a two-color gradient. */
  background: Background
  palette: Palette
  /** 1 to 6 shapes, drawn in order (the last one is on top). */
  shapes: ShapeLayer[]
  /** Stacked halos: 1 = just the glow, more = wider, fainter rings of it. */
  layers: number
  /** 0 to 1: how much the edges wobble. */
  warp: number
  light: Light
  grain: Grain
  motion: Motion
}

/** Slider limits, shared by the interface and by validation. */
export const LIMITS = {
  seed: [0, 999999],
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
  const { light, grain } = recipe
  const shapes = recipe.shapes
    .slice(0, MAX_SHAPES)
    .map((shape) => applyFill(clampShape(shape), recipe.palette.stops))
  return {
    ...recipe,
    seed: Math.round(clamp(recipe.seed, LIMITS.seed)),
    background: cleanBackground(recipe.background),
    canvas: {
      preset: recipe.canvas.preset,
      width: Math.round(clamp(recipe.canvas.width, LIMITS.canvasSide)),
      height: Math.round(clamp(recipe.canvas.height, LIMITS.canvasSide)),
    },
    shapes: shapes.length > 0 ? shapes : [createShape()],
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
    background: backgroundFromBase('dark'),
    palette,
    shapes: [
      createShape('box', { ramp: rampFromPalette(palette.stops), fill: { mode: 'all' } }),
    ],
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
  // Recipes from before there were several shapes have one `shape` and one `spread`.
  const legacy = r.shapes === undefined
  const old = (data as { shape?: Record<string, unknown>; spread?: unknown }) ?? {}
  if (legacy) {
    const fields = ['x', 'y', 'width', 'height', 'roundness', 'rotation']
    if (
      !old.shape ||
      fields.some((f) => typeof old.shape?.[f] !== 'number') ||
      typeof old.spread !== 'number'
    ) {
      throw new RecipeError('This recipe is missing some numbers.')
    }
  } else if (
    !Array.isArray(r.shapes) ||
    r.shapes.length < 1 ||
    r.shapes.length > MAX_SHAPES
  ) {
    throw new RecipeError(`A recipe needs 1 to ${MAX_SHAPES} shapes.`)
  }
  // Recipes from before backgrounds have a "dark" or "light" canvas setting. It becomes the
  // matching brand background color, so those recipes draw exactly as they did.
  const oldBase = (data as { canvasBase?: unknown }).canvasBase
  if (r.background === undefined && oldBase !== 'dark' && oldBase !== 'light') {
    throw new RecipeError('This recipe has no background.')
  }
  const background: Background =
    r.background !== undefined
      ? cleanBackground(r.background)
      : backgroundFromBase(oldBase as 'dark' | 'light')
  const mode = r.motion?.mode ?? 'still'
  if (!MOTION_MODES.some((m) => m.id === mode)) {
    throw new RecipeError('Motion must be Still, Breathe or Drift.')
  }
  const width = r.canvas!.width
  const height = r.canvas!.height
  const palette = validatePalette({ ...r.palette, version: PALETTE_VERSION })
  // Older recipes color a shape with "the whole palette" or one palette stop. They become
  // a ramp: the palette's colors evenly spaced and fully solid (or the stop's three tones).
  const withRamp = (shape: Partial<ShapeLayer> & { color?: number | null }) => {
    const ramp =
      shape.ramp ??
      rampFromLegacyColor(shape.color, palette.stops, (hex) =>
        deriveStops(hex, DEFAULT_DERIVE),
      )
    // Recipes from before the Color choice: a gradient that is still exactly the palette
    // becomes "All colors"; anything else stays as its own custom gradient.
    const fill: ShapeFill =
      shape.fill ??
      (isPaletteRamp(clampRamp(ramp, ramp), palette.stops.length)
        ? { mode: 'all' }
        : { mode: 'custom' })
    return { ...shape, ramp, fill }
  }
  const shapes: ShapeLayer[] = legacy
    ? [shapeFromLegacy(withRamp(old.shape as Partial<ShapeLayer>), old.spread as number)]
    : (r.shapes as Partial<ShapeLayer>[]).map((shape) => clampShape(withRamp(shape)))
  const rest = {
    ...(r as Recipe & { shape?: unknown; spread?: unknown; canvasBase?: unknown }),
  }
  delete rest.canvasBase
  delete rest.shape
  delete rest.spread
  return clampRecipe({
    ...rest,
    shapes,
    background,
    canvas: { preset: presetForSize(width, height), width, height },
    motion: {
      mode,
      duration: r.motion?.duration ?? 8,
      strength: r.motion?.strength ?? DEFAULT_MOTION_STRENGTH,
    },
    palette,
  })
}
