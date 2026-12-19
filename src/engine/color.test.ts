import { converter } from 'culori'
import { describe, expect, it } from 'vitest'
import { buildRamp, deriveStops, lightnessOf, RAMP_SAMPLES } from './color'
import { hexToRgb } from './hex'

const toOklch = converter('oklch')

describe('buildRamp', () => {
  it('starts and ends on the first and last stop', () => {
    const ramp = buildRamp(['#941F26', '#F6333F', '#FBADB2'])
    expect(ramp).toHaveLength(RAMP_SAMPLES)
    const [r, g, b] = hexToRgb('#941F26')
    expect(ramp[0][0]).toBeCloseTo(r / 255, 2)
    expect(ramp[0][1]).toBeCloseTo(g / 255, 2)
    expect(ramp[0][2]).toBeCloseTo(b / 255, 2)
    const [lr, lg, lb] = hexToRgb('#FBADB2')
    expect(ramp.at(-1)![0]).toBeCloseTo(lr / 255, 2)
    expect(ramp.at(-1)![1]).toBeCloseTo(lg / 255, 2)
    expect(ramp.at(-1)![2]).toBeCloseTo(lb / 255, 2)
  })

  it('passes through the middle stop', () => {
    // Three stops, evenly spaced, so the middle one sits at 50%. With 17 samples the
    // middle sample is exactly t = 0.5.
    const ramp = buildRamp(['#000000', '#F6333F', '#FFFFFF'], 17)
    const [r, g, b] = hexToRgb('#F6333F')
    expect(ramp[8][0]).toBeCloseTo(r / 255, 2)
    expect(ramp[8][1]).toBeCloseTo(g / 255, 2)
    expect(ramp[8][2]).toBeCloseTo(b / 255, 2)
  })

  it('blends in OKLCH, not in plain RGB', () => {
    // Red to green: a plain RGB mix goes through muddy olive (#808000). OKLCH keeps
    // the mix lighter and more colorful.
    const mid = buildRamp(['#FF0000', '#00FF00'], 3)[1]
    const plainRgbMid = [0.5, 0.5, 0]
    expect(
      Math.abs(mid[0] - plainRgbMid[0]) + Math.abs(mid[1] - plainRgbMid[1]),
    ).toBeGreaterThan(0.05)
    const asOklch = toOklch({ mode: 'rgb', r: mid[0], g: mid[1], b: mid[2] })
    expect(asOklch.c).toBeGreaterThan(0.15)
  })

  it('goes smoothly from one end to the other', () => {
    const ramp = buildRamp(['#194AA6', '#6D40CC', '#ADCDFB'])
    for (let i = 1; i < ramp.length; i++) {
      for (let channel = 0; channel < 3; channel++) {
        expect(Math.abs(ramp[i][channel] - ramp[i - 1][channel])).toBeLessThan(0.15)
      }
    }
  })

  it('keeps every value on screen (0 to 1)', () => {
    for (const stops of [
      ['#FF0000', '#0000FF'],
      ['#00FFFF', '#FF00FF', '#FFFF00', '#000000'],
      ['#FFFFFF', '#000000'],
    ]) {
      for (const rgb of buildRamp(stops)) {
        for (const value of rgb) {
          expect(value).toBeGreaterThanOrEqual(0)
          expect(value).toBeLessThanOrEqual(1)
        }
      }
    }
  })

  it('gives exactly the same result every time', () => {
    const stops = ['#941F26', '#6D40CC', '#FBADB2', '#0D2F61']
    expect(JSON.stringify(buildRamp(stops))).toBe(JSON.stringify(buildRamp(stops)))
  })

  it('accepts 2 to 5 stops only', () => {
    expect(() => buildRamp(['#FF0000'])).toThrow(/2 to 5/)
    expect(() =>
      buildRamp(['#111111', '#222222', '#333333', '#444444', '#555555', '#666666']),
    ).toThrow(/2 to 5/)
  })

  it('refuses anything that is not a hex color, CMYK included', () => {
    expect(() => buildRamp(['#FF0000', 'cmyk(0,100,100,0)'])).toThrow(/not a hex color/)
    expect(() => buildRamp(['#FF0000', 'red'])).toThrow(/not a hex color/)
  })
})

describe('deriveStops', () => {
  it('makes a deeper edge, the chosen color, and a lighter glow', () => {
    const [edge, color, glow] = deriveStops('#F6333F')
    expect(color).toBe('#F6333F')
    expect(lightnessOf(edge)).toBeLessThan(lightnessOf(color))
    expect(lightnessOf(glow)).toBeGreaterThan(lightnessOf(color))
  })

  it('keeps the hue', () => {
    const hueOf = (hex: string) => toOklch(hex)?.h as number
    const [edge, color, glow] = deriveStops('#6D40CC')
    expect(Math.abs(hueOf(edge) - hueOf(color))).toBeLessThan(4)
    expect(Math.abs(hueOf(glow) - hueOf(color))).toBeLessThan(4)
  })

  it('does nothing at 0 and goes further at 1', () => {
    const none = deriveStops('#F6333F', { lighter: 0, deeper: 0 })
    expect(none).toEqual(['#F6333F', '#F6333F', '#F6333F'])
    const some = deriveStops('#F6333F', { lighter: 0.5, deeper: 0.5 })
    const lots = deriveStops('#F6333F', { lighter: 1, deeper: 1 })
    expect(lightnessOf(lots[2])).toBeGreaterThan(lightnessOf(some[2]))
    expect(lightnessOf(lots[0])).toBeLessThan(lightnessOf(some[0]))
  })

  it('always gives colors the screen can show', () => {
    for (const hex of [
      '#FF0000',
      '#00FFFF',
      '#FFD502',
      '#8850FF',
      '#FFFFFF',
      '#000000',
    ]) {
      for (const stop of deriveStops(hex, { lighter: 1, deeper: 1 })) {
        expect(stop).toMatch(/^#[0-9A-F]{6}$/)
      }
    }
  })

  it('copes with greys', () => {
    const [edge, color, glow] = deriveStops('#8E8E93')
    expect(color).toBe('#8E8E93')
    expect(lightnessOf(edge)).toBeLessThan(lightnessOf(glow))
    const [blackEdge] = deriveStops('#000000')
    expect(blackEdge).toBe('#000000')
  })

  it('clamps out-of-range amounts and refuses non-hex input', () => {
    expect(deriveStops('#F6333F', { lighter: 5, deeper: -2 })).toEqual(
      deriveStops('#F6333F', { lighter: 1, deeper: 0 }),
    )
    expect(() => deriveStops('cmyk(0,1,1,0)')).toThrow(/not a hex color/)
  })

  it('gives exactly the same result every time', () => {
    expect(deriveStops('#3182F6')).toEqual(deriveStops('#3182F6'))
  })
})
