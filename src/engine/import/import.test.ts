import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { extractPalette } from './cluster'
import { toHex } from './color'
import { parseCssColors } from './css'
import { parseHexList } from './hexlist'
import {
  colorsForMode,
  groupColors,
  modesOf,
  readColorFiles,
  readPastedColors,
  uniqueHexes,
} from './index'
import { assignRoles, autoPalette, bestColors } from './roles'
import { parseSvgColors } from './svg'

const here = import.meta.dirname
const fixture = (name: string) => readFileSync(join(here, 'fixtures', name))
const figma = (name: string) =>
  new Uint8Array(
    readFileSync(join(here, '..', '..', '..', 'tokens', 'figma', 'defg', name)),
  )
const input = (name: string, bytes: Uint8Array | Buffer) => ({
  name,
  bytes: new Uint8Array(bytes),
})

describe('toHex', () => {
  it('reads screen colors in any CSS form', () => {
    expect(toHex('#f33')).toBe('#FF3333')
    expect(toHex('rgb(0 128 255)')).toBe('#0080FF')
    expect(toHex('hsl(0 100% 50%)')).toBe('#FF0000')
    expect(toHex('red')).toBe('#FF0000')
    expect(toHex('oklch(0.7 0.15 30)')).toMatch(/^#[0-9A-F]{6}$/)
  })
  it('skips things that are not visible screen colors', () => {
    for (const text of [
      'none',
      'transparent',
      'currentColor',
      'url(#a)',
      'cmyk(0 0 0 1)',
      'rgba(0,0,0,0)',
      'banana',
    ]) {
      expect(toHex(text)).toBeNull()
    }
  })
})

describe('pasted hex lists', () => {
  it('reads commas, spaces, lines and bare hex', () => {
    const { colors } = parseHexList('#F6333F, 941f26\n#fff rgb(10 20 30)')
    expect(colors.map((c) => c.hex)).toEqual(['#F6333F', '#941F26', '#FFFFFF', '#0A141E'])
  })
  it('reports what it could not use, and never accepts CMYK', () => {
    const imp = readPastedColors('#fff, cmyk(0,0,0,1), hello')
    expect(imp.colors).toHaveLength(1)
    expect(imp.warnings[0]).toContain('Skipped 2')
  })
})

describe('SVG', () => {
  const colors = parseSvgColors(fixture('logo.svg').toString())
  it('reads fill, stroke, style and <style> colors, most used first', () => {
    expect(colors[0].hex).toBe('#FF5500')
    expect(colors.map((c) => c.hex).sort()).toEqual(
      ['#00AA66', '#0000FF', '#111111', '#FF5500'].sort(),
    )
  })
  it('ignores none, currentColor and url() paints', () => {
    expect(colors.some((c) => c.hex === '#000000')).toBe(false)
  })
})

describe('CSS custom properties', () => {
  const colors = parseCssColors(fixture('brand.css').toString(), 'brand')
  const find = (name: string, mode: string | null) =>
    colors.find((c) => c.path.join('-') === name && c.mode === mode)?.hex

  it('follows var() references, with fallbacks', () => {
    expect(find('surface-page', null)).toBe('#1C1C1E')
    expect(find('text-link', null)).toBe('#00AAFF')
  })
  it('reads shadcn-style hsl triples', () => {
    expect(find('bg', null)).toMatch(/^#[0-9A-F]{6}$/)
    expect(find('shadcn-bg', null)).toMatch(/^#[0-9A-F]{6}$/)
  })
  it('splits Dark and Light from selectors and media queries', () => {
    expect(find('surface-page', 'Dark')).toBe('#000000')
    expect(find('surface-page', 'Light')).toBe('#FFFFFF')
    expect(find('brand-red-500', 'Dark')).toBe('#FF6670')
  })
  it('skips values that are not colors', () => {
    expect(colors.some((c) => c.path.join('-') === 'radius')).toBe(false)
  })
})

describe('token JSON', () => {
  it('reads W3C tokens and resolves aliases, chains, objects and OKLCH', async () => {
    const { result } = await readColorFiles([
      input('w3c.tokens.json', fixture('w3c.tokens.json')),
    ])
    const get = (p: string) => result.colors.find((c) => c.path.join('.') === p)?.hex
    expect(get('color.brand.red.500')).toBe('#E11D48')
    expect(get('color.action.primary')).toBe('#E11D48')
    expect(get('color.action.chained')).toBe('#E11D48')
    expect(get('color.brand.red.700')).toBe('#991A26')
    expect(get('color.brand.ink')).toMatch(/^#[0-9A-F]{6}$/)
    expect(result.colors.some((c) => c.path.includes('space'))).toBe(false)
    expect(result.warnings.join(' ')).toContain('1 tokens pointed at colors')
  })

  it('reads Tokens Studio sets and themes as Light and Dark', async () => {
    const { result } = await readColorFiles([
      input('tokens.json', fixture('tokens-studio.json')),
    ])
    expect(modesOf(result)).toEqual(['Light', 'Dark'])
    const light = colorsForMode(result, 'Light')
    const dark = colorsForMode(result, 'Dark')
    expect(light.find((c) => c.path.join('.') === 'surface')?.hex).toBe('#DBEAFE')
    expect(dark.find((c) => c.path.join('.') === 'surface')?.hex).toBe('#0B1220')
    expect(dark.find((c) => c.path.join('.') === 'accent')?.hex).toBe('#2563EB')
    expect(light.some((c) => c.path.join('.') === 'accent')).toBe(false)
  })

  it('refuses nothing silently: a broken JSON file is reported', async () => {
    const { result } = await readColorFiles([input('x.json', Buffer.from('{oops'))])
    expect(result.colors).toHaveLength(0)
    expect(result.warnings[0]).toContain('not valid JSON')
  })

  it('breaks reference loops instead of hanging', async () => {
    const loop = {
      a: { $type: 'color', $value: '{b}' },
      b: { $type: 'color', $value: '{a}' },
    }
    const { result } = await readColorFiles([
      input('loop.json', Buffer.from(JSON.stringify(loop))),
    ])
    expect(result.colors).toHaveLength(0)
  })
})

describe('the DEFG Figma export (tokens/figma/defg)', () => {
  it('reads Mapped.zip as Light and Dark', async () => {
    const { result } = await readColorFiles([input('Mapped.zip', figma('Mapped.zip'))])
    expect(modesOf(result).sort()).toEqual(['Dark', 'Light'])
    const page = (mode: string) =>
      colorsForMode(result, mode).find((c) => c.path.join('/') === 'Surface/page')?.hex
    expect(page('Light')).toBe('#FFFFFF')
    expect(page('Dark')).toBe('#000000')
    const heading = colorsForMode(result, 'Light').find(
      (c) => c.path.join('/') === 'Text/headings',
    )
    expect(heading?.hex).toBe('#000000')
  })

  it('reads Brand.zip with its color scales and no modes', async () => {
    const { result } = await readColorFiles([input('Brand.zip', figma('Brand.zip'))])
    expect(modesOf(result)).toEqual([])
    const red500 = result.colors.find((c) => c.path.join('/') === 'red/500')
    expect(red500?.hex).toBe('#F6333F')
    const groups = groupColors(result.colors, 'scale').map((g) => g.name)
    expect(groups).toEqual(expect.arrayContaining(['red', 'grey', 'blue', 'iris']))
    expect(result.colors.every((c) => /^#[0-9A-F]{6}$/.test(c.hex))).toBe(true)
  })

  it('reads all four collections together, sharing Brand colors with both modes', async () => {
    const files = ['Brand', 'Alias', 'Mapped', 'Responsive'].map((n) =>
      input(`${n}.zip`, figma(`${n}.zip`)),
    )
    const { result } = await readColorFiles(files)
    expect(modesOf(result).sort()).toEqual(['Dark', 'Light'])
    const dark = colorsForMode(result, 'Dark')
    expect(dark.some((c) => c.path.join('/') === 'red/500')).toBe(true) // shared
    expect(
      colorsForMode(result, 'Light').find((c) => c.path.join('/') === 'Surface/page')
        ?.hex,
    ).toBe('#FFFFFF')
    // Groups by name: Text, Surface, ...
    expect(groupColors(dark, 'name').map((g) => g.name)).toContain('Surface')
    expect(result.warnings).toEqual([])
  })

  it('opens a zip of zips', async () => {
    const outer = new JSZip()
    outer.file('Brand.zip', figma('Brand.zip'))
    outer.file('Mapped.zip', figma('Mapped.zip'))
    const bytes = await outer.generateAsync({ type: 'uint8array' })
    const { result } = await readColorFiles([input('export.zip', bytes)])
    expect(modesOf(result).sort()).toEqual(['Dark', 'Light'])
    expect(result.colors.length).toBeGreaterThan(50)
  })

  it('reads a zip holding plain CSS and JSON, and says when a zip is not a zip', async () => {
    const zip = new JSZip()
    zip.file('theme/brand.css', fixture('brand.css'))
    zip.file('__MACOSX/junk.json', '{')
    const { result } = await readColorFiles([
      input('mix.zip', await zip.generateAsync({ type: 'uint8array' })),
    ])
    expect(result.kinds).toContain('css')
    expect(result.warnings).toEqual([])
    await expect(readColorFiles([input('bad.zip', Buffer.from('nope'))])).rejects.toThrow(
      'could not be opened',
    )
  })
})

/** A flat RGBA image: [r,g,b] repeated `count` times. */
function pixels(parts: [number[], number][]): Uint8ClampedArray {
  const out: number[] = []
  for (const [rgb, count] of parts) for (let i = 0; i < count; i++) out.push(...rgb, 255)
  return new Uint8ClampedArray(out)
}

describe('image colors', () => {
  const grey = [128, 128, 128]
  const red = [225, 29, 72]
  const blue = [37, 99, 235]
  const green = [22, 163, 74]
  const yellow = [250, 204, 21]
  const purple = [147, 51, 234]
  const img = pixels([
    [grey, 6000],
    [[140, 140, 140], 2000],
    [red, 700],
    [blue, 500],
    [green, 400],
    [yellow, 300],
    [purple, 250],
  ])

  it('finds the vivid colors even when a dull background fills most of the picture', () => {
    const swatches = extractPalette(img)
    expect(swatches.length).toBeGreaterThanOrEqual(5)
    expect(swatches.length).toBeLessThanOrEqual(8)
    const hexes = swatches.map((s) => s.hex)
    // Every vivid color has a swatch very close to it.
    for (const rgb of [red, blue, green, yellow, purple]) {
      const near = hexes.some((h) => {
        const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
        return Math.hypot(v[0] - rgb[0], v[1] - rgb[1], v[2] - rgb[2]) < 40
      })
      expect(near, `no swatch near rgb(${rgb})`).toBe(true)
    }
    // The grey wall is 85% of the pixels but must not take most of the weight.
    const greyish = swatches.filter((s) => {
      const v = [1, 3, 5].map((i) => parseInt(s.hex.slice(i, i + 2), 16))
      return Math.max(...v) - Math.min(...v) < 20
    })
    expect(greyish.reduce((s, c) => s + c.weight, 0)).toBeLessThan(0.45)
  })

  it('merges near-duplicates (two greys become one)', () => {
    const swatches = extractPalette(img)
    const greyish = swatches.filter((s) => {
      const v = [1, 3, 5].map((i) => parseInt(s.hex.slice(i, i + 2), 16))
      return Math.max(...v) - Math.min(...v) < 20
    })
    expect(greyish.length).toBe(1)
  })

  it('is deterministic', () => {
    expect(extractPalette(img)).toEqual(extractPalette(img))
  })

  it('handles flat, empty and transparent pictures', () => {
    expect(extractPalette(pixels([[red, 100]]))).toHaveLength(1)
    expect(extractPalette(new Uint8ClampedArray(0))).toEqual([])
    expect(extractPalette(new Uint8ClampedArray([1, 2, 3, 0, 4, 5, 6, 0]))).toEqual([])
  })

  it('returns colors sorted by weight, weights adding to 1', () => {
    const s = extractPalette(img)
    expect(s.map((x) => x.weight)).toEqual(
      [...s.map((x) => x.weight)].sort((a, b) => b - a),
    )
    expect(s.reduce((t, x) => t + x.weight, 0)).toBeCloseTo(1)
  })
})

describe('roles', () => {
  const colors = ['#000000', '#1C1C1E', '#F6333F', '#FBADB2', '#F2F4F6', '#2563EB']

  it('gives accent the most saturated, highlight the lightest vibrant', () => {
    const r = assignRoles(colors, 'dark')
    expect(r.accent).toBe('#F6333F')
    expect(r.highlight).toBe('#FBADB2')
  })

  it('picks base by canvas: darkest quiet on dark, lightest quiet on light', () => {
    expect(assignRoles(colors, 'dark').base).toBe('#000000')
    expect(assignRoles(colors, 'light').base).toBe('#F2F4F6')
  })

  it('never uses a color twice and orders stops base, accent, highlight', () => {
    const { stops } = autoPalette(colors, 'dark')
    expect(stops).toEqual(['#000000', '#F6333F', '#FBADB2'])
    expect(new Set(stops).size).toBe(stops.length)
  })

  it('copes with very few colors', () => {
    expect(autoPalette(['#F6333F'], 'dark').stops).toEqual(['#F6333F'])
    expect(autoPalette(['#F6333F', '#000000'], 'dark').stops).toHaveLength(2)
    expect(autoPalette([], 'dark').stops).toEqual([])
  })

  it('works on the DEFG scales', async () => {
    const { result } = await readColorFiles([input('Brand.zip', figma('Brand.zip'))])
    const { roles } = autoPalette(uniqueHexes(result.colors), 'dark')
    expect(roles.accent).toBeTruthy()
    expect(roles.base).toBeTruthy()
  })
})

describe('bestColors', () => {
  const sample = [
    '#101010',
    '#EEEEEE',
    '#F6333F',
    '#FBADB2',
    '#2563EB',
    '#16A34A',
    '#FACC15',
  ]
  it('gives 3 to 5 colors: the three roles, plus clearly different extras', () => {
    const best = bestColors(sample, 'dark')
    expect(best.length).toBeGreaterThanOrEqual(4)
    expect(best.length).toBeLessThanOrEqual(5)
    expect(new Set(best).size).toBe(best.length)
    const { roles } = autoPalette(sample, 'dark')
    expect(best[0]).toBe(roles.base)
    expect(best.at(-2)).toBe(roles.accent)
    expect(best.at(-1)).toBe(roles.highlight)
  })
  it('is the old three-color result when there are only three colors', () => {
    expect(bestColors(['#101010', '#F6333F', '#FBADB2'], 'dark')).toEqual([
      '#101010',
      '#F6333F',
      '#FBADB2',
    ])
  })
  it('skips colors that look the same, and is repeatable', () => {
    const twins = ['#101010', '#F6333F', '#FBADB2', '#F7343F', '#F6343F']
    expect(bestColors(twins, 'dark')).toHaveLength(3)
    expect(bestColors(sample, 'dark')).toEqual(bestColors([...sample].reverse(), 'dark'))
  })
  it('gives fewer when there are fewer colors', () => {
    expect(bestColors(['#101010', '#F6333F'], 'dark')).toHaveLength(2)
    expect(bestColors(['#F6333F'], 'dark').length).toBeLessThan(2)
  })
})
