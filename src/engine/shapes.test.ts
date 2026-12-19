import { RAMP_SAMPLES, createRampStop, rampFromPalette, type Ramp } from './ramp'
import { describe, expect, it } from 'vitest'
import { compileRecipe } from './compile'
import { createPalette } from './palette'
import { createDefaultRecipe, parseRecipe, serializeRecipe, clampRecipe } from './recipe'
import {
  changeShapeType,
  clampShape,
  createShape,
  MAX_SHAPES,
  SHAPE_CONTROLS,
  SHAPE_LIMITS,
  SHAPE_TYPES,
  type ShapeKey,
  type ShapeType,
} from './shapes'
import { buildRecipeLink, readRecipeFromHash } from './share'

const palette = createPalette('T', ['#941F26', '#F6333F', '#FBADB2'])
const base = createDefaultRecipe(palette)
const withShapes = (shapes: ReturnType<typeof createShape>[]) => ({ ...base, shapes })
const TYPES = SHAPE_TYPES.map((t) => t.id)

describe('shape types', () => {
  it('has the seven types', () => {
    expect(TYPES).toEqual(['box', 'ellipse', 'capsule', 'ring', 'arc', 'polygon', 'blob'])
  })

  it('gives each type its own sliders', () => {
    expect(SHAPE_CONTROLS.capsule).toEqual(['length', 'thickness'])
    expect(SHAPE_CONTROLS.ring).toEqual(['radius', 'thickness'])
    expect(SHAPE_CONTROLS.arc).toEqual(['radius', 'thickness', 'sweep'])
    expect(SHAPE_CONTROLS.polygon).toEqual(['sides', 'size', 'roundness'])
    expect(SHAPE_CONTROLS.blob).toEqual(['size', 'irregularity'])
    for (const type of TYPES) {
      for (const key of SHAPE_CONTROLS[type]) expect(SHAPE_LIMITS[key]).toBeDefined()
    }
  })

  it('every type is a rounded-box peer: position, rotation, retention, spread, color, opacity', () => {
    for (const type of TYPES) {
      const shape = createShape(type)
      for (const key of [
        'x',
        'y',
        'rotation',
        'retention',
        'spread',
        'opacity',
      ] as ShapeKey[]) {
        expect(shape[key]).toBeTypeOf('number')
      }
      expect(shape.ramp.stops.length).toBeGreaterThanOrEqual(2)
    }
  })

  it('compiles every type, and each one reaches the shader as its own kind', () => {
    const codes = TYPES.map(
      (type) => compileRecipe(withShapes([createShape(type)]), '#000000').shapes[0].type,
    )
    expect(codes).toEqual([0, 1, 2, 3, 4, 5, 6])
  })

  it('keeps every number in range and fills in missing ones', () => {
    const wild = clampShape({
      type: 'polygon',
      sides: 99,
      sweep: -5,
      opacity: 4,
      x: NaN,
    })
    expect(wild.sides).toBe(8)
    expect(wild.sweep).toBe(SHAPE_LIMITS.sweep[0])
    expect(wild.opacity).toBe(1)
    expect(wild.x).toBe(0.5)
    expect(clampShape({ type: 'nonsense' as ShapeType }).type).toBe('box')
    expect(clampShape({ sides: 4.6 }).sides).toBe(5)
  })

  it('allows 1 to 6 shapes', () => {
    const many = Array.from({ length: 9 }, () => createShape('ring'))
    expect(clampRecipe(withShapes(many)).shapes).toHaveLength(MAX_SHAPES)
    expect(clampRecipe(withShapes([])).shapes).toHaveLength(1)
    const bad = JSON.parse(serializeRecipe(base))
    bad.shapes = []
    expect(() => parseRecipe(JSON.stringify(bad))).toThrow('1 to 6 shapes')
  })
})

describe('shape parameters reach the shader as pixels', () => {
  const only = (type: ShapeType, patch = {}) =>
    compileRecipe(withShapes([createShape(type, patch)]), '#000000').shapes[0]

  it('capsule: length and thickness', () => {
    const s = only('capsule', { length: 0.8, thickness: 0.2 })
    expect(s.params[0]).toBeCloseTo(((0.8 - 0.2) / 2) * 720) // straight half-length
    expect(s.params[1]).toBeCloseTo(0.1 * 720) // end radius
  })
  it('ring and arc: radius and thickness; arc also its sweep', () => {
    expect(only('ring', { radius: 0.3, thickness: 0.1 }).params.slice(0, 2)).toEqual([
      216, 36,
    ])
    const arc = only('arc', { radius: 0.3, thickness: 0.1, sweep: 180 })
    expect(arc.params[2]).toBeCloseTo(1) // sin of half the sweep
    expect(arc.params[3]).toBeCloseTo(0, 5)
  })
  it('polygon: sides and roundness', () => {
    const sharp = only('polygon', { sides: 6, roundness: 0 })
    expect(sharp.params[2]).toBe(6)
    expect(sharp.params[1]).toBe(0)
    expect(only('polygon', { sides: 6, roundness: 1 }).params[1]).toBeGreaterThan(0)
  })
  it('blob: lumps follow the recipe seed, and irregularity 0 is a circle', () => {
    const a = compileRecipe({ ...withShapes([createShape('blob')]), seed: 5 }, '#000000')
      .shapes[0]
    const again = compileRecipe(
      { ...withShapes([createShape('blob')]), seed: 5 },
      '#000000',
    ).shapes[0]
    const other = compileRecipe(
      { ...withShapes([createShape('blob')]), seed: 6 },
      '#000000',
    ).shapes[0]
    expect(again).toEqual(a)
    expect(other.extra).not.toEqual(a.extra)
    const round = only('blob', { irregularity: 0 })
    expect(round.params.slice(1)).toEqual([0, 0, 0])
    expect(only('blob', { irregularity: 1 }).params[1]).toBeGreaterThan(0)
  })
  it('each blob in a recipe grows its own lumps', () => {
    const two = compileRecipe(
      withShapes([createShape('blob'), createShape('blob')]),
      '#000000',
    )
    expect(two.shapes[0].extra).not.toEqual(two.shapes[1].extra)
  })
})

describe('per-shape color, opacity and spread', () => {
  it('each shape bakes its own gradient, and a link past the palette uses its last color', () => {
    const whole = compileRecipe(withShapes([createShape('box')]), '#000000').shapes[0]
      .ramp
    const mine = rampFromPalette(['#FF0000', '#0000FF'])
    const own = compileRecipe(
      withShapes([
        createShape('box', {
          ramp: { ...mine, stops: mine.stops.map((s) => ({ ...s, link: null })) },
        }),
      ]),
      '#000000',
    ).shapes[0].ramp
    expect(own).not.toEqual(whole)
    expect(own).toHaveLength(RAMP_SAMPLES * 4)
    const past = rampFromPalette(5)
    const far = compileRecipe(withShapes([createShape('box', { ramp: past })]), '#000000')
      .shapes[0].ramp
    expect(far).toHaveLength(RAMP_SAMPLES * 4)
  })
  it('passes opacity, spread and retention through for every shape', () => {
    const c = compileRecipe(
      withShapes([
        createShape('ring', { opacity: 0.3, spread: 0.2, retention: 0.7 }),
        createShape('blob', { opacity: 0.9, spread: 0.6 }),
      ]),
      '#000000',
    )
    expect(c.shapes.map((s) => s.opacity)).toEqual([0.3, 0.9])
    expect(c.shapes[0].spread).toBeCloseTo(0.2 * 720)
    expect(c.shapes[0].retention).toBe(0.7)
  })
})

describe('recipes with several shapes', () => {
  const fade: Ramp = {
    space: 'oklch',
    stops: [
      createRampStop({ position: 0, link: 0 }),
      createRampStop({ position: 0.5, link: null, color: '#FF8800', opacity: 0.6 }),
      createRampStop({ position: 1, link: 2, opacity: 0 }),
    ],
  }
  const many = withShapes([
    createShape('ring', { x: 0.3, ramp: fade }),
    createShape('arc', { x: 0.7, sweep: 200, opacity: 0.6 }),
    createShape('polygon', { sides: 7, retention: 0.5 }),
    createShape('blob', { irregularity: 0.9, ramp: { ...fade, space: 'srgb' } }),
  ])

  it('survive a save, a load and a share link', () => {
    expect(parseRecipe(serializeRecipe(many))).toEqual(many)
    const link = buildRecipeLink('http://localhost/', many)
    expect(readRecipeFromHash(new URL(link).hash)).toEqual(many)
    expect(link.length).toBeLessThan(2500)
  })

  it('compile to identical numbers after a round trip, and are repeatable', () => {
    const again = parseRecipe(serializeRecipe(many))
    for (const phase of [0, 0.4]) {
      expect(compileRecipe(again, '#000000', phase)).toEqual(
        compileRecipe(many, '#000000', phase),
      )
    }
  })

  it('move out of step in Drift so they do not travel as one block', () => {
    const drifting = {
      ...many,
      motion: { mode: 'drift' as const, duration: 8, strength: 0.8 },
    }
    const start = compileRecipe(drifting, '#000000', 0).shapes
    const later = compileRecipe(drifting, '#000000', 0.25).shapes
    const moved = later.map((s, i) => s.center[0] - start[i].center[0])
    expect(Math.abs(moved[0] - moved[1])).toBeGreaterThan(5)
  })
})

describe('switching type', () => {
  it('keeps position, glow, gradient and opacity', () => {
    const ring = createShape('ring', {
      x: 0.2,
      y: 0.7,
      spread: 0.3,
      retention: 0.4,
      ramp: rampFromPalette(['#112233', '#445566']),
      opacity: 0.5,
      rotation: 20,
    })
    const blob = changeShapeType(ring, 'blob')
    expect(blob).toMatchObject({
      type: 'blob',
      x: 0.2,
      y: 0.7,
      spread: 0.3,
      retention: 0.4,
      ramp: ring.ramp,
      opacity: 0.5,
      rotation: 20,
    })
  })

  it('a polygon starts with crisp corners, not as a circle, and a box goes back to round', () => {
    const polygon = createShape('polygon')
    expect(polygon.roundness).toBeLessThan(0.3)
    expect(changeShapeType(createShape('box'), 'polygon').roundness).toBeLessThan(0.3)
    expect(changeShapeType(polygon, 'box').roundness).toBe(1)
    expect(
      changeShapeType(createShape('box', { roundness: 0.2 }), 'ellipse').roundness,
    ).toBe(0.2)
  })
})
