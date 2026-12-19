import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { convertTokens, makeColor } from './convert.ts'
import type { MappingConfig, TokenSources } from './convert.ts'
import { ROOT, buildBrand, checkBrandId, listBrands } from './load.ts'

// ---------- tiny hand-made Figma data, for testing rules and error messages ----------

const color = (hex: string, alias?: string) => ({
  $type: 'color',
  $value: { hex },
  $extensions: alias ? { 'com.figma.aliasData': { targetVariableName: alias } } : {},
})
const text = (value: string) => ({ $type: 'string', $value: value })
const num = (value: number) => ({ $type: 'number', $value: value })
const size = (fontSize: number, lineHeight: number) => ({
  'font size': num(fontSize),
  'line height': num(lineHeight),
})

function mini(overrides: Partial<TokenSources> = {}): TokenSources {
  const mapped = {
    Surface: { page: color('#FFFFFF', 'Neutral/white') },
    Text: {
      headings: color('#000000', 'Neutral/black'),
      body: color('#1C1C1E', 'Neutral/900'),
    },
  }
  return {
    brand: {
      red: { '500': color('#F6333F'), '50': color('#FEEBEC'), '700': color('#941F26') },
      foundation: { white: color('#FFFFFF') },
      'Font family': { theFuture: text('The Future') },
      'Font weight': { Regular: text('Regular') },
    },
    alias: {
      Primary: { '50': color('#FEEBEC', 'red/50'), '500': color('#F6333F', 'red/500') },
      Error: { '500': color('#F6333F', 'red/500') },
    },
    mapped: { light: mapped, dark: mapped },
    responsiveDesktop: {
      h1: size(36, 48),
      h2: size(32, 40),
      h3: size(28, 34),
      h4: size(24, 28),
      h5: size(22, 26),
      h6: size(17, 22),
      'paragraph md': size(17, 24),
    },
    ...overrides,
  }
}

const config: MappingConfig = {
  name: 'Mini',
  fullName: 'Mini Brand',
  typography: {
    headings: Object.fromEntries(
      ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map((level) => [
        level,
        { fontFamily: 'theFuture', fontWeight: 'Regular' },
      ]),
    ),
  },
  palettes: [
    {
      id: 'p',
      name: 'P',
      base: 'red/700',
      accent: 'red/500',
      highlight: 'foundation/white',
    },
  ],
}

describe('color conversion', () => {
  it('keeps the hex and adds OKLCH', () => {
    const red = makeColor('#F6333F')
    expect(red.hex).toBe('#F6333F')
    expect(red.oklch.l).toBeGreaterThan(0.5)
    expect(red.oklch.c).toBeGreaterThan(0.15)
    expect(red.oklch.h).toBeGreaterThan(15)
    expect(red.oklch.h).toBeLessThan(35)
  })

  it('gives white and black no hue instead of an invented one', () => {
    expect(makeColor('#FFFFFF').oklch).toEqual({ l: 1, c: 0, h: null })
    expect(makeColor('#000000').oklch).toEqual({ l: 0, c: 0, h: null })
  })
})

describe('convertTokens', () => {
  it('labels a scale by the Alias name covering the most steps', () => {
    const brand = convertTokens('mini', mini(), config)
    expect(brand.scales.red.label).toBe('Primary')
    expect(brand.scales.red.alsoLabeledAs).toEqual(['Error'])
  })

  it('breaks a tie by file order', () => {
    const alias = {
      Error: { '500': color('#F6333F', 'red/500') },
      Primary: { '500': color('#F6333F', 'red/500') },
    }
    expect(convertTokens('mini', mini({ alias }), config).scales.red.label).toBe('Error')
  })

  it('leaves a scale with no Alias name unlabeled', () => {
    const brand = convertTokens('mini', mini({ alias: {} }), config)
    expect(brand.scales.red.label).toBeNull()
    expect(brand.scales.red.alsoLabeledAs).toEqual([])
  })

  it('orders steps from lightest to darkest', () => {
    const brand = convertTokens('mini', mini(), config)
    expect(Object.keys(brand.scales.red.steps)).toEqual(['50', '500', '700'])
  })

  it('ignores number aliases such as border radius', () => {
    const alias = { 'Border Radius': { sm: num(4) }, Primary: {} }
    expect(() => convertTokens('mini', mini({ alias }), config)).not.toThrow()
  })

  it('stops when an alias color points at a scale that does not exist', () => {
    const alias = { Primary: { '500': color('#F6333F', 'purple/500') } }
    expect(() => convertTokens('mini', mini({ alias }), config)).toThrow(
      /no "purple" scale/,
    )
  })

  it('stops with a clear message when a palette uses a color that does not exist', () => {
    const bad = { ...config, palettes: [{ ...config.palettes[0], accent: 'red/999' }] }
    expect(() => convertTokens('mini', mini(), bad)).toThrow(
      /palette "P" accent is "red\/999"/,
    )
  })

  it('stops when a heading uses a font that is not in Brand', () => {
    const bad = {
      ...config,
      typography: {
        headings: {
          ...config.typography.headings,
          h6: { fontFamily: 'comicSans', fontWeight: 'Regular' },
        },
      },
    }
    expect(() => convertTokens('mini', mini(), bad)).toThrow(
      /h6 uses the font "comicSans".*Available: theFuture/,
    )
  })

  it('stops when a heading uses a weight that is not in Brand', () => {
    const bad = {
      ...config,
      typography: {
        headings: {
          ...config.typography.headings,
          h1: { fontFamily: 'theFuture', fontWeight: 'Black' },
        },
      },
    }
    expect(() => convertTokens('mini', mini(), bad)).toThrow(/h1 uses the weight "Black"/)
  })

  it('stops when a heading has no font chosen', () => {
    const { h6: _skip, ...rest } = config.typography.headings
    void _skip
    expect(() =>
      convertTokens('mini', mini(), { ...config, typography: { headings: rest } }),
    ).toThrow(/no entry for "h6"/)
  })

  it('stops when Surface/page is missing', () => {
    const dark = {
      Text: { headings: color('#FFFFFF', 'Neutral/white'), body: color('#FFFFFF', 'x') },
    }
    const sources = mini()
    sources.mapped = { light: sources.mapped.light, dark }
    expect(() => convertTokens('mini', sources, config)).toThrow(/Surface\/page/)
  })
})

describe('the real DEFG export', () => {
  const brand = buildBrand('defg')

  it('has all seven color scales with their steps', () => {
    const counts = Object.fromEntries(
      Object.entries(brand.scales).map(([id, scale]) => [
        id,
        Object.keys(scale.steps).length,
      ]),
    )
    expect(counts).toEqual({
      grey: 10,
      blue: 9,
      red: 10,
      orange: 9,
      green: 9,
      yellow: 9,
      iris: 9,
    })
  })

  it('has the four foundation colors', () => {
    expect(Object.keys(brand.foundation)).toEqual([
      'white',
      'black',
      'off-white',
      'off-black',
    ])
  })

  it('labels scales by purpose and leaves iris as an extra', () => {
    const labels = Object.fromEntries(
      Object.entries(brand.scales).map(([id, s]) => [id, s.label]),
    )
    expect(labels).toEqual({
      grey: 'Neutral',
      blue: 'Information',
      red: 'Primary',
      orange: 'Caution',
      green: 'Success',
      yellow: 'Warning',
      iris: null,
    })
    expect(brand.scales.red.alsoLabeledAs).toEqual(['Error'])
  })

  it('reads the base color and text colors for Light and Dark', () => {
    expect(brand.background.light.hex).toBe('#FFFFFF')
    expect(brand.background.dark.hex).toBe('#000000')
    expect(brand.text.light.heading.hex).toBe('#000000')
    expect(brand.text.dark.heading.hex).toBe('#FFFFFF')
    expect(brand.text.light.body.hex).toBe('#1C1C1E')
    expect(brand.text.dark.body.hex).toBe('#F9FAFB')
  })

  it('keeps fonts and the Desktop sizes', () => {
    expect(Object.values(brand.typography.fontFamilies)).toEqual([
      'The Future',
      'The Future Mono',
    ])
    expect(Object.values(brand.typography.fontWeights)).toEqual([
      'Light',
      'Regular',
      'Bold',
    ])
    expect(brand.typography.paragraphs.md).toEqual({ fontSize: 17, lineHeight: 24 })
  })

  it('has the heading styles: The Future Bold for H1-H5, The Future Mono for H6', () => {
    const h = brand.typography.headings
    const sizes = Object.fromEntries(
      Object.entries(h).map(([level, s]) => [level, `${s.fontSize}/${s.lineHeight}`]),
    )
    expect(sizes).toEqual({
      h1: '36/48',
      h2: '32/40',
      h3: '28/34',
      h4: '24/28',
      h5: '22/26',
      h6: '17/22',
    })
    for (const level of ['h1', 'h2', 'h3', 'h4', 'h5']) {
      expect(h[level]).toMatchObject({
        fontFamily: 'The Future',
        fontFamilyToken: 'theFuture',
        fontWeight: 'Bold',
      })
    }
    expect(h.h6).toMatchObject({
      fontFamily: 'The Future Mono',
      fontFamilyToken: 'theFutureMono',
    })
  })

  it('has the three starter palettes with resolved colors', () => {
    expect(brand.palettes.map((p) => p.name)).toEqual(['DEFG Red', 'Red + Iris', 'Cool'])
    expect(brand.palettes[0].base).toMatchObject({ token: 'red/700', hex: '#941F26' })
    expect(brand.palettes[2].highlight).toMatchObject({
      token: 'blue/200',
      hex: '#ADCDFB',
    })
  })

  it('gives the same result every time it runs', () => {
    expect(JSON.stringify(buildBrand('defg'))).toBe(JSON.stringify(brand))
  })

  it('matches the committed src/brands/defg.json, so nobody edited it by hand', () => {
    const committed = readFileSync(join(ROOT, 'src', 'brands', 'defg.json'), 'utf8')
    expect(committed).toBe(JSON.stringify(brand, null, 2) + '\n')
  })
})

describe('listBrands', () => {
  it('finds every brand folder in tokens/figma', () => {
    expect(listBrands()).toContain('defg')
  })
})

describe('checkBrandId', () => {
  it('accepts plain names and rejects anything that could be a path', () => {
    expect(checkBrandId('defg')).toBe('defg')
    expect(() => checkBrandId(undefined)).toThrow()
    expect(() => checkBrandId('../etc')).toThrow()
    expect(() => checkBrandId('DEFG')).toThrow()
  })
})
