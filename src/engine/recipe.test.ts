import { describe, expect, it } from 'vitest'
import { compileRecipe } from './compile'
import { createPalette } from './palette'
import {
  applyShapePreset,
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
    const tall = compileRecipe(
      { ...recipe, canvas: { width: 720, height: 1280 } },
      '#000000',
    )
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
