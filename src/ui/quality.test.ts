import { describe, expect, it } from 'vitest'
import { MIN_SCALE, previewScale } from './quality'

const base = {
  artboardWidth: 1280,
  displayWidth: 366,
  pixelRatio: 3,
  busy: false,
}

describe('previewScale', () => {
  it('desktops and tablets always draw in full, whatever the screen', () => {
    for (const layout of ['desktop', 'tablet'] as const) {
      expect(previewScale({ ...base, layout })).toBe(1)
      expect(previewScale({ ...base, layout, busy: true })).toBe(1)
      expect(previewScale({ ...base, layout, displayWidth: 100, pixelRatio: 1 })).toBe(1)
    }
  })

  it('a phone draws as many pixels as it can show, with the density cap', () => {
    // 366 css px x 1.5 (cap, not 3) / 1280
    expect(previewScale({ ...base, layout: 'mobile' })).toBeCloseTo((366 * 1.5) / 1280, 1)
    // A low-density phone needs fewer.
    expect(previewScale({ ...base, layout: 'mobile', pixelRatio: 1 })).toBeCloseTo(
      366 / 1280,
      1,
    )
    // Never less than needed: rounded up to the next 5%.
    expect(previewScale({ ...base, layout: 'mobile' })).toBeGreaterThanOrEqual(
      (366 * 1.5) / 1280,
    )
    expect(previewScale({ ...base, layout: 'mobile' }) * 20).toBeCloseTo(
      Math.round(previewScale({ ...base, layout: 'mobile' }) * 20),
    )
  })

  it('a phone draws less while busy, and never below the floor or above full', () => {
    const idle = previewScale({ ...base, layout: 'mobile' })
    const busy = previewScale({ ...base, layout: 'mobile', busy: true })
    expect(busy).toBeLessThan(idle)
    expect(busy).toBeGreaterThanOrEqual(MIN_SCALE)
    expect(previewScale({ ...base, layout: 'mobile', displayWidth: 5000 })).toBe(1)
    expect(
      previewScale({ ...base, layout: 'mobile', displayWidth: 10, busy: true }),
    ).toBe(MIN_SCALE)
  })

  it('draws in full when the size on screen is not known yet', () => {
    expect(previewScale({ ...base, layout: 'mobile', displayWidth: 0 })).toBe(1)
  })
})
