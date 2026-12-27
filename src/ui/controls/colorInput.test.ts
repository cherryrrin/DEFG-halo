import { describe, expect, it } from 'vitest'
import { hexToRgb, parseChannel, parseHex, rgbToHex } from './colorInput'

describe('parseHex', () => {
  it('reads hex in any case, with or without #, and short form', () => {
    expect(parseHex('#f6333f')).toBe('#F6333F')
    expect(parseHex('F6333F')).toBe('#F6333F')
    expect(parseHex('  #fff ')).toBe('#FFFFFF')
  })

  it('refuses CMYK, color names, OKLCH and nonsense', () => {
    expect(parseHex('cmyk(0, 100, 100, 0)')).toBeNull()
    expect(parseHex('device-cmyk(0 1 1 0)')).toBeNull()
    expect(parseHex('red')).toBeNull()
    expect(parseHex('oklch(0.6 0.2 25)')).toBeNull()
    expect(parseHex('#12345')).toBeNull()
    expect(parseHex('')).toBeNull()
  })
})

describe('RGB conversion', () => {
  it('goes from hex to RGB and back without changing the color', () => {
    expect(hexToRgb('#F6333F')).toEqual([246, 51, 63])
    expect(rgbToHex([246, 51, 63])).toBe('#F6333F')
    expect(rgbToHex(hexToRgb('#0D2F61'))).toBe('#0D2F61')
  })

  it('keeps channels inside 0-255', () => {
    expect(rgbToHex([300, -5, 12.4])).toBe('#FF000C')
  })

  it('reads a channel only if it is a whole number, capped at 255', () => {
    expect(parseChannel('0')).toBe(0)
    expect(parseChannel(' 128 ')).toBe(128)
    expect(parseChannel('999')).toBe(255)
    expect(parseChannel('')).toBeNull()
    expect(parseChannel('12.5')).toBeNull()
    expect(parseChannel('-3')).toBeNull()
    expect(parseChannel('abc')).toBeNull()
  })
})

describe('hsv', () => {
  it('round-trips colors through the picker model', async () => {
    const { hsvToRgb, rgbToHsv } = await import('./colorInput')
    for (const hex of [
      '#F6333F',
      '#941F26',
      '#FBADB2',
      '#000000',
      '#FFFFFF',
      '#3A5BFF',
    ]) {
      expect(rgbToHex(hsvToRgb(rgbToHsv(hexToRgb(hex))))).toBe(hex)
    }
  })
})
