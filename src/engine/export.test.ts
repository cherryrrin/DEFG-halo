import { describe, expect, it } from 'vitest'
import { compileRecipe } from './compile'
import { exportSize, planTiles, recipeAtSize } from './export'
import { createPalette } from './palette'
import { canvasFor, createDefaultRecipe, parseRecipe, serializeRecipe } from './recipe'
import { buildRecipeLink, decodeRecipe, readRecipeFromHash, ShareError } from './share'

const recipe = {
  ...createDefaultRecipe(createPalette('T', ['#941F26', '#F6333F', '#FBADB2'])),
  seed: 4242,
  canvas: canvasFor('story'),
  warp: 0.7,
  layers: 5,
  motion: { mode: 'drift' as const, duration: 12, strength: 0.7 },
}

describe('export sizes', () => {
  it('keeps the format when scaling to a long side', () => {
    expect(exportSize({ width: 1280, height: 720 }, 3840)).toEqual({
      width: 3840,
      height: 2160,
    })
    expect(exportSize({ width: 720, height: 1280 }, 1920)).toEqual({
      width: 1080,
      height: 1920,
    })
    expect(exportSize({ width: 1600, height: 400 }, 3200)).toEqual({
      width: 3200,
      height: 800,
    })
  })

  it('scales the grain with the picture, nothing else about the look', () => {
    const big = recipeAtSize(recipe, 1440, 2560)
    expect(big.grain.size).toBeCloseTo(recipe.grain.size * 2)
    expect(big.seed).toBe(recipe.seed)
    expect(big.shapes).toEqual(recipe.shapes)
  })
})

describe('tiles', () => {
  it('cover the picture exactly once, with no gaps or overlaps', () => {
    for (const [w, h, side] of [
      [50, 30, 16],
      [100, 100, 2048],
      [64, 32, 32],
      [7, 13, 4],
    ] as const) {
      const covered = new Set<string>()
      let area = 0
      for (const t of planTiles(w, h, side)) {
        expect(t.width).toBeLessThanOrEqual(side)
        expect(t.height).toBeLessThanOrEqual(side)
        area += t.width * t.height
        for (let x = t.x; x < t.x + t.width; x += 1) {
          for (let y = t.y; y < t.y + t.height; y += 1) covered.add(`${x},${y}`)
        }
      }
      expect(area).toBe(w * h)
      expect(covered.size).toBe(w * h)
    }
  })
})

describe('share link and recipe file', () => {
  it('a link restores the exact recipe', () => {
    const link = buildRecipeLink('http://localhost:5173/?x=1#/old', recipe)
    expect(link.startsWith('http://localhost:5173/#r=')).toBe(true)
    expect(readRecipeFromHash(new URL(link).hash)).toEqual(recipe)
  })

  it('carries retention in the link', () => {
    const kept = { ...recipe, shapes: [{ ...recipe.shapes[0], retention: 0.8 }] }
    const link = buildRecipeLink('http://localhost/', kept)
    expect(readRecipeFromHash(new URL(link).hash)?.shapes[0].retention).toBe(0.8)
  })

  it('stays reasonably short', () => {
    expect(buildRecipeLink('http://localhost/', recipe).length).toBeLessThan(900)
  })

  it('ignores other hashes and explains damaged links', () => {
    expect(readRecipeFromHash('#/swatches')).toBeNull()
    expect(readRecipeFromHash('')).toBeNull()
    expect(() => readRecipeFromHash('#r=abc')).toThrow(ShareError)
    expect(() => decodeRecipe('not a token!')).toThrow(ShareError)
    const link = buildRecipeLink('http://localhost/', recipe)
    expect(() => readRecipeFromHash(new URL(link).hash.slice(0, -10))).toThrow(ShareError)
  })

  it('an exported then re-imported recipe compiles to identical numbers', () => {
    const again = parseRecipe(serializeRecipe(recipe))
    for (const phase of [0, 0.3, 0.77]) {
      expect(compileRecipe(again, '#000000', phase)).toEqual(
        compileRecipe(recipe, '#000000', phase),
      )
    }
    const viaLink = readRecipeFromHash(
      new URL(buildRecipeLink('http://x/', recipe)).hash,
    )!
    expect(compileRecipe(viaLink, '#000000')).toEqual(compileRecipe(recipe, '#000000'))
  })
})
