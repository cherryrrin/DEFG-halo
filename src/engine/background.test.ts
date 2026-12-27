import { describe, expect, it } from 'vitest'
import {
  BRAND_BACKGROUNDS,
  backgroundFromBase,
  backgroundIsDark,
  cleanBackground,
  hasLowContrast,
  lightnessOf,
  type Background,
} from './background'
import { compileRecipe } from './compile'
import { createPalette } from './palette'
import { bakeRamp, rampFromColor } from './ramp'
import { createDefaultRecipe, parseRecipe, serializeRecipe } from './recipe'
import { buildRecipeLink, readRecipeFromHash } from './share'

const palette = createPalette('Test', ['#FBADB2', '#F6333F', '#941F26'])
const recipe = createDefaultRecipe(palette)

/** A recipe file as saved before backgrounds: a "dark" or "light" canvas setting. */
const oldFile = (base: 'dark' | 'light') => {
  const data = JSON.parse(serializeRecipe(recipe))
  delete data.background
  data.canvasBase = base
  return JSON.stringify(data)
}

describe('background', () => {
  it('the old Dark and Light settings become the brand Light and Dark colors', () => {
    expect(BRAND_BACKGROUNDS).toEqual({ dark: '#000000', light: '#FFFFFF' })
    expect(parseRecipe(oldFile('dark')).background).toEqual(backgroundFromBase('dark'))
    expect(parseRecipe(oldFile('light')).background).toEqual({
      kind: 'solid',
      color: '#FFFFFF',
    })
  })

  it('old recipes compile to exactly the numbers they always did', () => {
    const dark = compileRecipe(parseRecipe(oldFile('dark')))
    expect(dark.base).toEqual([0, 0, 0])
    expect(dark.background.gradient).toBe(false)
    expect(dark).toEqual(compileRecipe(recipe))
    expect(compileRecipe(parseRecipe(oldFile('light'))).base).toEqual([1, 1, 1])
  })

  it('a saved recipe keeps its background and no longer has a canvas setting', () => {
    const gradient: Background = {
      kind: 'gradient',
      from: '#0B1F4B',
      to: '#F5E9A8',
      angle: 45,
    }
    const custom = { ...recipe, background: gradient }
    const saved = serializeRecipe(custom)
    expect(saved).not.toContain('canvasBase')
    expect(parseRecipe(saved)).toEqual(custom)
    // The shareable link carries it too.
    expect(
      readRecipeFromHash(new URL(buildRecipeLink('http://x/', custom)).hash),
    ).toEqual(custom)
  })

  it('a recipe with neither a background nor an old canvas setting is rejected', () => {
    const data = JSON.parse(serializeRecipe(recipe))
    delete data.background
    expect(() => parseRecipe(JSON.stringify(data))).toThrow()
  })

  it('repairs a broken background instead of drawing garbage', () => {
    expect(cleanBackground({ kind: 'solid', color: 'nope' })).toEqual(
      backgroundFromBase('dark'),
    )
    expect(cleanBackground({ kind: 'solid', color: '#abc' })).toEqual({
      kind: 'solid',
      color: '#AABBCC',
    })
    const g = cleanBackground({ kind: 'gradient', from: '#123', to: 'x', angle: 999 })
    expect(g).toMatchObject({ kind: 'gradient', from: '#112233', angle: 360 })
  })

  it('a gradient compiles to a direction, a length and a baked ramp; a solid to none', () => {
    const wide = {
      ...recipe,
      background: cleanBackground({
        kind: 'gradient',
        from: '#000000',
        to: '#FFFFFF',
        angle: 90,
      }),
    }
    const u = compileRecipe(wide)
    expect(u.background.gradient).toBe(true)
    expect(u.background.dir[0]).toBeCloseTo(1)
    expect(u.background.dir[1]).toBeCloseTo(0)
    // Toward the right, the gradient runs across the whole width.
    expect(u.background.extent).toBeCloseTo(recipe.canvas.width)
    expect(u.background.ramp).toHaveLength(256 * 4)
    // Black at the start, white at the end.
    expect(u.background.ramp[0]).toBeCloseTo(0, 3)
    expect(u.background.ramp[255 * 4]).toBeCloseTo(1, 3)
    expect(compileRecipe(wide)).toEqual(u)
    expect(compileRecipe(recipe).background.ramp).toHaveLength(0)
  })

  it('perceived lightness tells dark backgrounds from light ones', () => {
    expect(lightnessOf('#000000')).toBeCloseTo(0)
    expect(lightnessOf('#FFFFFF')).toBeCloseTo(1)
    expect(backgroundIsDark({ kind: 'solid', color: '#0B1F4B' })).toBe(true)
    expect(backgroundIsDark({ kind: 'solid', color: '#F5E9A8' })).toBe(false)
  })
})

describe('low contrast hint', () => {
  const glow = (color: string) => [bakeRamp(rampFromColor(0, color), [color])]
  const red = '#F6333F'

  it('is quiet for the normal pictures', () => {
    const all = [bakeRamp(recipe.shapes[0].ramp, palette.stops)]
    for (const color of ['#000000', '#FFFFFF', '#0B1F4B', '#808080', '#F5E9A8']) {
      expect(hasLowContrast({ kind: 'solid', color }, all)).toBe(false)
    }
  })

  it('speaks up when the background is almost the glow color', () => {
    expect(hasLowContrast({ kind: 'solid', color: red }, glow(red))).toBe(true)
    expect(hasLowContrast({ kind: 'solid', color: '#F7343F' }, glow(red))).toBe(true)
    expect(hasLowContrast({ kind: 'solid', color: '#000000' }, glow(red))).toBe(false)
  })

  it('checks both ends of a gradient', () => {
    const bg: Background = { kind: 'gradient', from: '#000000', to: red, angle: 90 }
    expect(hasLowContrast(bg, glow(red))).toBe(true)
  })
})
