// The shapes of a picture. A recipe holds a list of them (up to 6), drawn in order, each
// with its own type, sliders, glow (retention, spread), color and opacity. Every type
// shares position, rotation, retention, spread, color and opacity; the rest of the
// numbers depend on the type. Sizes are fractions of the artboard's shorter side.

import { MAX_STOPS } from './color'

export const MAX_SHAPES = 6

export const SHAPE_TYPES = [
  { id: 'box', label: 'Rounded box' },
  { id: 'ellipse', label: 'Ellipse' },
  { id: 'capsule', label: 'Capsule' },
  { id: 'ring', label: 'Ring' },
  { id: 'arc', label: 'Arc' },
  { id: 'polygon', label: 'Polygon' },
  { id: 'blob', label: 'Blob' },
] as const

export type ShapeType = (typeof SHAPE_TYPES)[number]['id']

export interface ShapeLayer {
  type: ShapeType
  /** Center, 0 to 1 across the artboard. */
  x: number
  y: number
  /** Degrees. */
  rotation: number
  /**
   * How well the glow keeps the shape as it fades. 0 = the glow rounds off into a blob,
   * 1 = its contours stay scaled copies of the shape.
   */
  retention: number
  /** How far the glow reaches past the shape. */
  spread: number
  /** 0 = invisible, 1 = full. */
  opacity: number
  /** Which palette stop colors this shape (0 = first), or null for the whole palette. */
  color: number | null

  // ---- type-specific ----
  /** box, ellipse */
  width: number
  height: number
  /** box, polygon: 0 = sharp corners, 1 = fully round. */
  roundness: number
  /** capsule: end to end. */
  length: number
  /** capsule, ring, arc: thickness of the band. */
  thickness: number
  /** ring, arc: radius of the band's middle. */
  radius: number
  /** arc: how much of the circle it covers, in degrees. */
  sweep: number
  /** polygon: number of sides. */
  sides: number
  /** polygon, blob: overall size (diameter). */
  size: number
  /** blob: 0 = a circle, 1 = very lumpy. The lumps come from the recipe seed. */
  irregularity: number
}

export type ShapeKey = Exclude<keyof ShapeLayer, 'type' | 'color'>

export const SHAPE_LIMITS: Record<ShapeKey, readonly [number, number]> = {
  x: [0, 1],
  y: [0, 1],
  rotation: [-180, 180],
  retention: [0, 1],
  spread: [0.02, 1.5],
  opacity: [0, 1],
  width: [0.05, 1.5],
  height: [0.05, 1.5],
  roundness: [0, 1],
  length: [0.1, 1.5],
  thickness: [0.02, 0.6],
  radius: [0.05, 0.8],
  sweep: [20, 360],
  sides: [3, 8],
  size: [0.1, 1.2],
  irregularity: [0, 1],
}

/** How to show each slider. */
export const SHAPE_STEPS: Partial<Record<ShapeKey, number>> = {
  sweep: 1,
  sides: 1,
  rotation: 1,
}

/** Which type-specific controls each type shows, in order. */
export const SHAPE_CONTROLS: Record<ShapeType, ShapeKey[]> = {
  box: ['width', 'height', 'roundness'],
  ellipse: ['width', 'height'],
  capsule: ['length', 'thickness'],
  ring: ['radius', 'thickness'],
  arc: ['radius', 'thickness', 'sweep'],
  polygon: ['sides', 'size', 'roundness'],
  blob: ['size', 'irregularity'],
}

export const SHAPE_CONTROL_LABELS: Record<ShapeKey, string> = {
  x: 'Position X',
  y: 'Position Y',
  rotation: 'Rotation',
  retention: 'Shape retention',
  spread: 'Spread',
  opacity: 'Opacity',
  width: 'Width',
  height: 'Height',
  roundness: 'Corner roundness',
  length: 'Length',
  thickness: 'Thickness',
  radius: 'Radius',
  sweep: 'Sweep angle',
  sides: 'Sides',
  size: 'Size',
  irregularity: 'Irregularity',
}

export const DEFAULT_SHAPE: ShapeLayer = {
  type: 'box',
  x: 0.5,
  y: 0.5,
  rotation: 0,
  retention: 0,
  spread: 0.5,
  opacity: 1,
  color: null,
  width: 0.4,
  height: 0.4,
  roundness: 1,
  length: 0.6,
  thickness: 0.12,
  radius: 0.25,
  sweep: 270,
  sides: 5,
  size: 0.4,
  irregularity: 0.4,
}

export function createShape(
  type: ShapeType = 'box',
  patch: Partial<ShapeLayer> = {},
): ShapeLayer {
  return changeShapeType({ ...DEFAULT_SHAPE, type: 'box' }, type, patch)
}

/** Corner roundness a new polygon starts with (a polygon at 100% is just a circle). */
const POLYGON_ROUNDNESS = 0.15

/**
 * Switch a shape to another type, keeping its position, glow, color and opacity. The one
 * shared slider that means different things is roundness: a box starts round, a polygon
 * starts with crisp corners.
 */
export function changeShapeType(
  shape: ShapeLayer,
  type: ShapeType,
  patch: Partial<ShapeLayer> = {},
): ShapeLayer {
  const next = { ...shape, type }
  if (type === 'polygon' && shape.type !== 'polygon') next.roundness = POLYGON_ROUNDNESS
  if (type !== 'polygon' && shape.type === 'polygon')
    next.roundness = DEFAULT_SHAPE.roundness
  return { ...next, ...patch }
}

const TYPE_IDS: string[] = SHAPE_TYPES.map((t) => t.id)

function clampNumber(
  value: unknown,
  fallback: number,
  [min, max]: readonly [number, number],
) {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback
  return Math.min(max, Math.max(min, n))
}

/** Fill in anything missing (older recipes) and pull every number into range. */
export function clampShape(input: Partial<ShapeLayer>): ShapeLayer {
  const type = TYPE_IDS.includes(input.type as string) ? (input.type as ShapeType) : 'box'
  const out = { ...DEFAULT_SHAPE, type } as ShapeLayer
  for (const key of Object.keys(SHAPE_LIMITS) as ShapeKey[]) {
    out[key] = clampNumber(input[key], DEFAULT_SHAPE[key], SHAPE_LIMITS[key])
  }
  out.sides = Math.round(out.sides)
  out.color =
    typeof input.color === 'number' && Number.isFinite(input.color)
      ? Math.min(MAX_STOPS - 1, Math.max(0, Math.round(input.color)))
      : null
  return out
}

/** Circle and rectangle are presets of the rounded box: they only set sliders. */
export const SHAPE_PRESETS = {
  circle: { width: 0.4, height: 0.4, roundness: 1, rotation: 0 },
  rectangle: { width: 0.6, height: 0.4, roundness: 0, rotation: 0 },
} as const satisfies Record<string, Partial<ShapeLayer>>

export type ShapePresetId = keyof typeof SHAPE_PRESETS

export function applyShapePreset(shape: ShapeLayer, id: ShapePresetId): ShapeLayer {
  return { ...shape, type: 'box', ...SHAPE_PRESETS[id] }
}

/** The single shape and spread that recipes had before there were several shapes. */
export function shapeFromLegacy(
  shape: Partial<ShapeLayer>,
  spread: number | undefined,
): ShapeLayer {
  return clampShape({ ...shape, type: 'box', spread })
}
