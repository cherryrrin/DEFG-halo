import { describe, expect, it } from 'vitest'
import { breatheWave, compileRecipe, easeLoop } from './compile'
import { createPalette } from './palette'
import {
  applyShapePreset,
  canvasFor,
  CANVAS_PRESETS,
  clampRecipe,
  createDefaultRecipe,
  parseRecipe,
  RecipeError,
  serializeRecipe,
  SHAPE_PRESETS,
} from './recipe'
import { subSeed } from './seed'

const palette = createPalette('Test', ['#941F26', '#F6333F', '#FBADB2'])
const recipe = createDefaultRecipe(palette)

describe('recipe', () => {
  it('survives a save and load unchanged', () => {
    expect(parseRecipe(serializeRecipe(recipe))).toEqual(recipe)
  })

  it('pulls out-of-range numbers back into range', () => {
    const wild = clampRecipe({
      ...recipe,
      layers: 99,
      warp: -3,
      shape: { ...recipe.shape, x: 5, rotation: 900 },
    })
    expect(wild.layers).toBe(6)
    expect(wild.warp).toBe(0)
    expect(wild.shape.x).toBe(1)
    expect(wild.shape.rotation).toBe(180)
  })

  it('rejects files that are not recipes', () => {
    expect(() => parseRecipe('nope')).toThrow(RecipeError)
    expect(() => parseRecipe('{"version":9}')).toThrow(RecipeError)
  })

  it('circle and rectangle are presets of the one shape', () => {
    expect(applyShapePreset(recipe.shape, 'circle').roundness).toBe(1)
    const rect = applyShapePreset(recipe.shape, 'rectangle')
    expect(rect.roundness).toBe(0)
    expect(rect.x).toBe(recipe.shape.x)
    expect(Object.keys(SHAPE_PRESETS)).toEqual(['circle', 'rectangle'])
  })
})

describe('compileRecipe', () => {
  it('gives identical numbers for the same seed and recipe', () => {
    expect(compileRecipe(recipe, '#000000')).toEqual(compileRecipe(recipe, '#000000'))
  })

  it('changes the seeds, and only the seeds, when the seed changes', () => {
    const a = compileRecipe(recipe, '#000000')
    const b = compileRecipe({ ...recipe, seed: 2 }, '#000000')
    expect(b.warpSeed).not.toBe(a.warpSeed)
    expect(b.grainSeed).not.toBe(a.grainSeed)
    expect({ ...b, warpSeed: 0, grainSeed: 0, ditherSeed: 0 }).toEqual({
      ...a,
      warpSeed: 0,
      grainSeed: 0,
      ditherSeed: 0,
    })
  })

  it('sizes the shape from the shorter side, so a circle stays a circle', () => {
    const wide = compileRecipe(recipe, '#000000')
    const tall = compileRecipe({ ...recipe, canvas: canvasFor('story') }, '#000000')
    expect(wide.half[0]).toBeCloseTo(wide.half[1])
    expect(tall.half).toEqual(wide.half)
    expect(wide.radius).toBeCloseTo(wide.half[0])
  })

  it('samples the palette into a 16 color ramp', () => {
    expect(compileRecipe(recipe, '#000000').ramp).toHaveLength(16)
  })
})

describe('seeds', () => {
  it('are stable and separate per purpose', () => {
    expect(subSeed(7, 'warp')).toBe(subSeed(7, 'warp'))
    expect(subSeed(7, 'warp')).not.toBe(subSeed(7, 'grain'))
    expect(subSeed(7, 'warp')).toBeLessThan(2 ** 31)
  })
})

describe('canvas formats', () => {
  it('offers hero, story, square and banner with the right shapes', () => {
    const ratio = (id: keyof typeof CANVAS_PRESETS) =>
      CANVAS_PRESETS[id].width / CANVAS_PRESETS[id].height
    expect(ratio('hero')).toBeCloseTo(16 / 9, 2)
    expect(ratio('story')).toBeCloseTo(9 / 16, 2)
    expect(ratio('square')).toBe(1)
    expect(ratio('banner')).toBe(4)
  })

  it('keeps the format through save and load, and spots custom sizes', () => {
    const story = { ...recipe, canvas: canvasFor('story') }
    expect(parseRecipe(serializeRecipe(story)).canvas.preset).toBe('story')
    const odd = {
      ...recipe,
      canvas: { preset: 'custom' as const, width: 800, height: 500 },
    }
    expect(parseRecipe(serializeRecipe(odd)).canvas.preset).toBe('custom')
  })

  it('reads old recipes without motion as Still', () => {
    const old = JSON.parse(serializeRecipe(recipe))
    delete old.motion
    expect(parseRecipe(JSON.stringify(old)).motion.mode).toBe('still')
  })
})

describe('motion', () => {
  const breathe = {
    ...recipe,
    motion: { mode: 'breathe' as const, duration: 8, strength: 0.6 },
  }
  const drift = {
    ...recipe,
    motion: { mode: 'drift' as const, duration: 8, strength: 0.6 },
  }

  it('Still ignores the loop position', () => {
    expect(compileRecipe(recipe, '#000000', 0.37)).toEqual(
      compileRecipe(recipe, '#000000', 0),
    )
  })

  it.each([breathe, drift])(
    'loops seamlessly ($motion.mode): the end is the start',
    (r) => {
      expect(compileRecipe(r, '#000000', 1)).toEqual(compileRecipe(r, '#000000', 0))
      const near = compileRecipe(r, '#000000', 0.9999)
      const start = compileRecipe(r, '#000000', 0)
      expect(near.spread).toBeCloseTo(start.spread, 1)
      expect(near.warpShift[0]).toBeCloseTo(start.warpShift[0], 0)
    },
  )

  it('is repeatable: the same loop position gives the same numbers', () => {
    expect(compileRecipe(drift, '#000000', 0.42)).toEqual(
      compileRecipe(drift, '#000000', 0.42),
    )
  })

  it('Breathe grows and shrinks the glow, Drift slides the wobble', () => {
    const spreads = [0, 0.25, 0.5, 0.75].map(
      (p) => compileRecipe(breathe, '#000000', p).spread,
    )
    expect(Math.max(...spreads)).toBeGreaterThan(Math.min(...spreads))
    expect(compileRecipe(drift, '#000000', 0.25).warpShift).not.toEqual(
      compileRecipe(drift, '#000000', 0).warpShift,
    )
  })

  it('easing never runs backwards and stays in range', () => {
    let last = -Infinity
    for (let i = 0; i <= 200; i++) {
      const u = easeLoop(i / 200)
      expect(u).toBeGreaterThan(last)
      last = u
      expect(Math.abs(breatheWave(i / 200))).toBeLessThanOrEqual(1 + 1e-9)
    }
  })
})

describe('retention', () => {
  it('defaults to 0 and loads old recipes without it as 0', () => {
    expect(recipe.shape.retention).toBe(0)
    const old = JSON.parse(serializeRecipe(recipe))
    delete old.shape.retention
    const loaded = parseRecipe(JSON.stringify(old))
    expect(loaded.shape.retention).toBe(0)
    expect(compileRecipe(loaded, '#000000')).toEqual(compileRecipe(recipe, '#000000'))
  })

  it('is kept in the recipe file, clamped to 0..1, and reaches the shader', () => {
    const kept = { ...recipe, shape: { ...recipe.shape, retention: 0.65 } }
    expect(parseRecipe(serializeRecipe(kept)).shape.retention).toBe(0.65)
    expect(compileRecipe(kept, '#000000').retention).toBe(0.65)
    expect(
      clampRecipe({ ...recipe, shape: { ...recipe.shape, retention: 7 } }).shape
        .retention,
    ).toBe(1)
  })
})

describe('motion strength', () => {
  const at = (mode: 'breathe' | 'drift', strength: number, phase: number) =>
    compileRecipe(
      { ...recipe, motion: { mode, duration: 8, strength } },
      '#000000',
      phase,
    )
  const still = compileRecipe(recipe, '#000000')

  it('strength 0 does not move at all', () => {
    for (const mode of ['breathe', 'drift'] as const) {
      for (const phase of [0, 0.2, 0.5, 0.9]) expect(at(mode, 0, phase)).toEqual(still)
    }
  })

  it('more strength means more movement', () => {
    const swing = (s: number) => at('breathe', s, 0.5).spread - at('breathe', s, 0).spread
    expect(swing(1)).toBeGreaterThan(swing(0.5))
    expect(swing(0.5)).toBeGreaterThan(swing(0.1))
    const travel = (s: number) =>
      Math.abs(at('drift', s, 0.25).center[0] - still.center[0])
    expect(travel(1)).toBeGreaterThan(travel(0.5))
  })

  it('is obvious at the default: the glow changes size by well over a third', () => {
    const big = at('breathe', 0.6, 0.5).spread
    const small = at('breathe', 0.6, 0).spread
    expect(big / small).toBeGreaterThan(1.4)
    // Drift carries the shape more than a tenth of the artboard's shorter side.
    expect(Math.abs(at('drift', 0.6, 0.25).center[0] - still.center[0])).toBeGreaterThan(
      72,
    )
  })

  it('Breathe stays in place and Drift keeps its size: the two are different moves', () => {
    expect(at('breathe', 1, 0.3).center).toEqual(still.center)
    expect(at('drift', 1, 0.3).half).toEqual(still.half)
    expect(at('drift', 1, 0).center).toEqual(still.center) // Drift starts from the Still picture
  })

  it('old recipes without strength get the default, and it is saved', () => {
    const old = JSON.parse(serializeRecipe(recipe))
    delete old.motion.strength
    expect(parseRecipe(JSON.stringify(old)).motion.strength).toBe(0.6)
    const set = {
      ...recipe,
      motion: { mode: 'drift' as const, duration: 8, strength: 0.9 },
    }
    expect(parseRecipe(serializeRecipe(set)).motion.strength).toBe(0.9)
  })
})
