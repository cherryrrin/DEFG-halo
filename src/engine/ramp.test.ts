import { describe, expect, it } from 'vitest'
import { buildRamp } from './color'
import { hexToRgb } from './hex'
import {
  MAX_RAMP_STOPS,
  RAMP_SAMPLES,
  addRampStop,
  bakeRamp,
  clampRamp,
  createRampStop,
  isPaletteRamp,
  moveRampColors,
  rampFromLegacyColor,
  rampFromPalette,
  reconcileRamp,
  removeRampStop,
  reverseRamp,
  sampleRamp,
  setRampStop,
  sortStops,
  type Ramp,
} from './ramp'

const palette = ['#941F26', '#F6333F', '#FBADB2']

const stop = (position: number, color: string, opacity = 1) =>
  createRampStop({ position, color, opacity })

const three: Ramp = {
  space: 'oklch',
  stops: [stop(0, '#FF0000'), stop(0.5, '#00FF00'), stop(1, '#0000FF')],
}

/** [L, a, b, alpha] of one baked sample. */
const at = (ramp: Ramp, t: number) => {
  const baked = bakeRamp(ramp, palette)
  const i = Math.round(t * (RAMP_SAMPLES - 1)) * 4
  return [...baked.slice(i, i + 4)]
}
const chroma = ([, a, b]: number[]) => Math.hypot(a, b)

describe('stops stay sorted', () => {
  it('sorts by position and keeps the order of stops that share one', () => {
    const a = stop(0.5, '#111111')
    const b = stop(0.2, '#222222')
    const c = stop(0.5, '#333333')
    expect(sortStops([a, b, c])).toEqual([b, a, c])
  })

  it('moving a stop past a neighbor re-sorts and says where it went', () => {
    const { ramp, index } = setRampStop(three, 0, { position: 0.7 })
    expect(ramp.stops.map((s) => s.color)).toEqual(['#00FF00', '#FF0000', '#0000FF'])
    expect(index).toBe(1)
  })

  it('clamps positions and opacities, fills gaps and sorts what it is given', () => {
    const ramp = clampRamp(
      {
        space: 'nonsense',
        stops: [
          { position: 9, opacity: -2, color: 'nope' },
          { position: -3, color: '#abc', midpoint: 0 },
        ],
      },
      three,
    )
    expect(ramp.space).toBe('oklch')
    expect(ramp.stops.map((s) => s.position)).toEqual([0, 1])
    expect(ramp.stops[0].color).toBe('#AABBCC')
    expect(ramp.stops[0].midpoint).toBeGreaterThanOrEqual(0.05)
    expect(ramp.stops[1]).toMatchObject({ opacity: 0, color: '#FFFFFF' })
  })

  it('falls back when there are fewer than 2 stops, and never keeps more than 8', () => {
    expect(clampRamp({ stops: [stop(0, '#000000')] }, three)).toBe(three)
    const many = { stops: Array.from({ length: 12 }, (_, i) => stop(i / 11, '#123456')) }
    expect(clampRamp(many, three).stops).toHaveLength(MAX_RAMP_STOPS)
  })

  it('adds a stop that looks like the ramp did there, and removes down to 2', () => {
    const before = sampleRamp(three, palette, 0.25)
    const { ramp, index } = addRampStop(three, 0.25, palette)
    expect(ramp.stops).toHaveLength(4)
    expect(ramp.stops[index].position).toBe(0.25)
    expect(sampleRamp(ramp, palette, 0.25).hex).toBe(before.hex)
    expect(removeRampStop(ramp, index).ramp.stops).toHaveLength(3)
    const two = removeRampStop(removeRampStop(three, 1).ramp, 0).ramp
    expect(two.stops).toHaveLength(2)
    expect(removeRampStop(two, 0).ramp).toBe(two)
    let full = three
    for (let i = 0; i < 10; i++) full = addRampStop(full, 0.1 + i / 20, palette).ramp
    expect(full.stops).toHaveLength(MAX_RAMP_STOPS)
  })
})

describe('reordering rows', () => {
  const four: Ramp = {
    space: 'oklch',
    stops: [
      { ...stop(0, '#111111', 1), link: 0, midpoint: 0.3 },
      { ...stop(0.2, '#222222', 0.8), midpoint: 0.4 },
      { ...stop(0.6, '#333333', 0.5), midpoint: 0.6 },
      { ...stop(1, '#444444', 0.2), midpoint: 0.5 },
    ],
  }

  it('swaps colors, links and opacities between two rows; positions stay put', () => {
    const next = moveRampColors(four, 0, 1)
    expect(next.stops.map((s) => s.position)).toEqual([0, 0.2, 0.6, 1])
    expect(next.stops.map((s) => s.color)).toEqual([
      '#222222',
      '#111111',
      '#333333',
      '#444444',
    ])
    expect(next.stops.map((s) => s.opacity)).toEqual([0.8, 1, 0.5, 0.2])
    expect(next.stops[1].link).toBe(0)
    expect(next.stops[0].link).toBeNull()
    // The way two stops meet belongs to the place, not the color.
    expect(next.stops.map((s) => s.midpoint)).toEqual([0.3, 0.4, 0.6, 0.5])
  })

  it('moves a row across several places like a list, and ignores a drop in place', () => {
    expect(moveRampColors(four, 0, 3).stops.map((s) => s.color)).toEqual([
      '#222222',
      '#333333',
      '#444444',
      '#111111',
    ])
    expect(moveRampColors(four, 2, 2)).toBe(four)
  })

  it('reversing twice gives the ramp back, and flips positions and midpoints', () => {
    const once = reverseRamp(four)
    expect(once.stops.map((s) => s.color)).toEqual([
      '#444444',
      '#333333',
      '#222222',
      '#111111',
    ])
    expect(once.stops.map((s) => s.position)).toEqual([0, 0.4, 0.8, 1])
    expect(once.stops[0].midpoint).toBeCloseTo(0.4) // 1 - 0.6: the mirrored 0.6 segment
    expect(reverseRamp(once)).toEqual(four)
  })
})

describe('interpolation', () => {
  it('matches the old evenly spaced palette gradient, so old recipes look the same', () => {
    const ramp = rampFromPalette(palette)
    const old = buildRamp(palette, 5)
    old.forEach((rgb, k) => {
      const [r, g, b] = hexToRgb(sampleRamp(ramp, palette, k / 4).hex)
      expect(Math.abs(r - rgb[0] * 255)).toBeLessThanOrEqual(1.5)
      expect(Math.abs(g - rgb[1] * 255)).toBeLessThanOrEqual(1.5)
      expect(Math.abs(b - rgb[2] * 255)).toBeLessThanOrEqual(1.5)
    })
  })

  it('holds the first color before the first stop and the last after the last', () => {
    const inset: Ramp = {
      space: 'oklch',
      stops: [stop(0.3, '#FF0000'), stop(0.7, '#0000FF')],
    }
    expect(at(inset, 0)).toEqual(at(inset, 0.2))
    expect(at(inset, 1)).toEqual(at(inset, 0.9))
  })

  it('mixes in OKLCH by default and in sRGB when asked, and they differ', () => {
    const a = at(three, 0.25)
    const b = at({ ...three, space: 'srgb' }, 0.25)
    expect(a).not.toEqual(b)
    // sRGB red-to-green passes through a dull middle; OKLCH keeps more color.
    expect(chroma(a)).toBeGreaterThan(chroma(b))
  })

  it('fading to transparent keeps the color: no gray, no dark fringe', () => {
    const fade: Ramp = {
      space: 'oklch',
      stops: [stop(0, '#FF0000'), stop(1, '#000000', 0)],
    }
    const solid = at({ ...fade, stops: [stop(0, '#FF0000'), stop(1, '#FF0000')] }, 0)
    for (const t of [0.2, 0.5, 0.8, 0.95]) {
      const s = at(fade, t)
      expect(s[0]).toBeCloseTo(solid[0], 2)
      expect(chroma(s)).toBeCloseTo(chroma(solid), 2)
      expect(s[3]).toBeCloseTo(1 - t, 2)
    }
    // Colors mixed without regard to opacity would turn dark here.
    const straight = buildRamp(['#FF0000', '#000000'], 3)[1]
    expect(straight[0]).toBeLessThan(0.7)
    expect(at(fade, 0.5)[0]).toBeGreaterThan(0.6)
  })

  it('the midpoint shifts where two stops meet', () => {
    const base = at(
      { space: 'oklch', stops: [stop(0, '#000000'), stop(1, '#FFFFFF')] },
      0.5,
    )
    const early = at(
      {
        space: 'oklch',
        stops: [{ ...stop(0, '#000000'), midpoint: 0.2 }, stop(1, '#FFFFFF')],
      },
      0.5,
    )
    const late = at(
      {
        space: 'oklch',
        stops: [{ ...stop(0, '#000000'), midpoint: 0.8 }, stop(1, '#FFFFFF')],
      },
      0.5,
    )
    expect(early[0]).toBeGreaterThan(base[0])
    expect(late[0]).toBeLessThan(base[0])
    // At the midpoint itself the mix is half and half.
    const half = at(
      {
        space: 'oklch',
        stops: [{ ...stop(0, '#000000'), midpoint: 0.25 }, stop(1, '#FFFFFF')],
      },
      0.25,
    )
    expect(half[0]).toBeCloseTo(base[0], 2)
  })

  it('is the same every time and bakes RAMP_SAMPLES samples', () => {
    const a = bakeRamp(three, palette)
    expect(a).toHaveLength(RAMP_SAMPLES * 4)
    expect(Array.from(bakeRamp({ ...three }, palette))).toEqual(Array.from(a))
  })

  it('linked stops follow the palette, custom ones do not', () => {
    const linked: Ramp = {
      space: 'oklch',
      stops: [createRampStop({ position: 0, link: 0 }), stop(1, '#0000FF')],
    }
    const one = bakeRamp(linked, ['#FF0000', '#00FF00'])
    const other = bakeRamp(linked, ['#FFFF00', '#00FF00'])
    expect(Array.from(one.slice(0, 4))).not.toEqual(Array.from(other.slice(0, 4)))
    const end = (b: Float32Array) => Array.from(b.slice(-4))
    expect(end(one)).toEqual(end(other))
  })
})

describe('older recipes and palette changes', () => {
  it('an old palette becomes evenly spaced, fully solid, linked stops', () => {
    const ramp = rampFromLegacyColor(null, palette, () => [])
    expect(ramp.stops.map((s) => [s.position, s.opacity, s.link])).toEqual([
      [0, 1, 0],
      [0.5, 1, 1],
      [1, 1, 2],
    ])
    expect(isPaletteRamp(ramp, 3)).toBe(true)
  })

  it("an old single-color setting becomes that color's three tones", () => {
    const ramp = rampFromLegacyColor(1, palette, (hex) => ['#000000', hex, '#FFFFFF'])
    expect(ramp.stops.map((s) => s.color)).toEqual(['#000000', '#F6333F', '#FFFFFF'])
    expect(ramp.stops.every((s) => s.link === null)).toBe(true)
  })

  it('a ramp nobody edited follows palette changes; an edited one keeps its colors', () => {
    const pristine = rampFromPalette(palette)
    const grown = [...palette, '#FFFFFF']
    expect(reconcileRamp(pristine, palette, grown, { kind: 'add' }).stops).toHaveLength(4)
    const edited = setRampStop(pristine, 1, { opacity: 0.5 }).ramp
    // Palette colors dragged: first goes to the end. The edited ramp keeps what each stop showed.
    const moved = reconcileRamp(edited, palette, [palette[1], palette[2], palette[0]], {
      kind: 'move',
      from: 0,
      to: 2,
    })
    expect(moved.stops.map((s) => s.link)).toEqual([2, 0, 1])
    // A removed palette color is kept as a custom color on the stops that used it.
    const removed = reconcileRamp(edited, palette, [palette[0], palette[2]], {
      kind: 'remove',
      index: 1,
    })
    expect(removed.stops.map((s) => s.link)).toEqual([0, null, 1])
    expect(removed.stops[1].color).toBe('#F6333F')
  })
})
