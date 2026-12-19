import { describe, expect, it } from 'vitest'
import { deriveStops } from './color'
import {
  PaletteError,
  addStop,
  moveStop,
  stopIndexAfterMove,
  buildShareUrl,
  createPalette,
  decodePaletteToken,
  disableDerive,
  enableDerive,
  encodePaletteToken,
  paletteFileName,
  parsePaletteJson,
  readShareParams,
  removeStop,
  renamePalette,
  serializePalette,
  setStop,
  updateDerive,
  validatePalette,
} from './palette'

const red = createPalette('DEFG Red', ['#941F26', '#F6333F', '#FBADB2'])

describe('validatePalette', () => {
  it('accepts a good palette and tidies the hex', () => {
    const palette = validatePalette({
      version: 1,
      name: '  Glow ',
      stops: ['#f6333f', 'fbadb2'],
    })
    expect(palette).toEqual({
      version: 1,
      name: 'Glow',
      mode: 'manual',
      stops: ['#F6333F', '#FBADB2'],
    })
  })

  it('needs 2 to 5 stops', () => {
    expect(() => validatePalette({ version: 1, stops: ['#FF0000'] })).toThrow(
      /2 to 5 colors; this one has 1/,
    )
    expect(() =>
      validatePalette({
        version: 1,
        stops: ['#111111', '#222222', '#333333', '#444444', '#555555', '#666666'],
      }),
    ).toThrow(/this one has 6/)
  })

  it('refuses CMYK and anything that is not hex, saying which stop', () => {
    expect(() =>
      validatePalette({ version: 1, stops: ['#FF0000', 'cmyk(0,100,100,0)'] }),
    ).toThrow(/Stop 2 isn't a hex color.*CMYK is not supported/)
    expect(() => validatePalette({ version: 1, stops: ['#FF0000', 'red'] })).toThrow(
      /Stop 2/,
    )
    expect(() => validatePalette({ version: 1, stops: ['#FF0000', 12] })).toThrow(
      /Stop 2/,
    )
  })

  it('refuses an unknown version, non-objects and a missing list', () => {
    expect(() => validatePalette({ version: 2, stops: ['#000000', '#FFFFFF'] })).toThrow(
      /version 2/,
    )
    expect(() => validatePalette(null)).toThrow(/isn't a palette/)
    expect(() => validatePalette([])).toThrow(/isn't a palette/)
    expect(() => validatePalette({ version: 1 })).toThrow(/no list of stops/)
  })

  it('names a palette that has no name', () => {
    expect(validatePalette({ version: 1, stops: ['#000000', '#FFFFFF'] }).name).toBe(
      'Untitled palette',
    )
  })

  it('checks derived palettes: 3 stops, valid color, amounts from 0 to 1', () => {
    const good = {
      version: 1,
      mode: 'derived',
      stops: ['#941F26', '#F6333F', '#FBADB2'],
      derive: { color: '#F6333F', lighter: 0.5, deeper: 0.5 },
    }
    expect(validatePalette(good).derive).toEqual(good.derive)
    expect(() => validatePalette({ ...good, stops: ['#941F26', '#F6333F'] })).toThrow(
      /exactly 3/,
    )
    expect(() => validatePalette({ ...good, derive: undefined })).toThrow(
      /needs its "derive"/,
    )
    expect(() =>
      validatePalette({ ...good, derive: { ...good.derive, color: 'cmyk' } }),
    ).toThrow(/derive color/)
    expect(() =>
      validatePalette({ ...good, derive: { ...good.derive, lighter: 2 } }),
    ).toThrow(/0 to 1/)
    expect(() => validatePalette({ ...good, mode: 'magic' })).toThrow(
      /"manual" or "derived"/,
    )
  })
})

describe('palette files', () => {
  it('saves and loads without changing anything', () => {
    const derived = enableDerive(red)
    for (const palette of [red, derived]) {
      expect(parsePaletteJson(serializePalette(palette))).toEqual(palette)
    }
  })

  it('writes keys in a fixed order', () => {
    expect(Object.keys(JSON.parse(serializePalette(enableDerive(red))))).toEqual([
      'version',
      'name',
      'mode',
      'stops',
      'derive',
    ])
  })

  it('says so when a file is not JSON', () => {
    expect(() => parsePaletteJson('not json {')).toThrow(PaletteError)
    expect(() => parsePaletteJson('not json {')).toThrow(/isn't valid JSON/)
  })

  it('makes a safe file name', () => {
    expect(paletteFileName(red)).toBe('defg-red.json')
    expect(paletteFileName(renamePalette(red, '../../Evil / name!!'))).toBe(
      'evil-name.json',
    )
    expect(paletteFileName(renamePalette(red, '???'))).toBe('palette.json')
  })
})

describe('editing stops', () => {
  it('changes one stop and leaves the original alone', () => {
    const next = setStop(red, 1, '#3182f6')
    expect(next.stops).toEqual(['#941F26', '#3182F6', '#FBADB2'])
    expect(red.stops[1]).toBe('#F6333F')
  })

  it('refuses a bad color or a missing stop', () => {
    expect(() => setStop(red, 1, 'cmyk(1,1,1,1)')).toThrow(/Stop 2/)
    expect(() => setStop(red, 9, '#000000')).toThrow(/no such stop/)
  })

  it('adds a blended stop before the last one, up to 5', () => {
    const four = addStop(red)
    expect(four.stops).toHaveLength(4)
    expect(four.stops[0]).toBe('#941F26')
    expect(four.stops[3]).toBe('#FBADB2')
    expect(four.stops[1]).toBe('#F6333F')
    expect(four.stops[2]).toMatch(/^#[0-9A-F]{6}$/)
    const five = addStop(four)
    expect(five.stops).toHaveLength(5)
    expect(addStop(five)).toBe(five)
  })

  it('removes a stop, down to 2', () => {
    const two = removeStop(red, 1)
    expect(two.stops).toEqual(['#941F26', '#FBADB2'])
    expect(removeStop(two, 0)).toBe(two)
  })
})

describe('derive from one color', () => {
  it('starts from the middle stop and makes three stops', () => {
    const derived = enableDerive(red)
    expect(derived.mode).toBe('derived')
    expect(derived.derive?.color).toBe('#F6333F')
    expect(derived.stops).toEqual(deriveStops('#F6333F'))
    expect(derived.stops[1]).toBe('#F6333F')
  })

  it('re-derives when the color or amounts change', () => {
    const blue = updateDerive(enableDerive(red), { color: '#3182F6' })
    expect(blue.stops).toEqual(deriveStops('#3182F6'))
    const softer = updateDerive(blue, { lighter: 0.9 })
    expect(softer.stops[2]).not.toBe(blue.stops[2])
    expect(softer.stops[0]).toBe(blue.stops[0])
  })

  it('keeps the three stops when switched off, so they can be edited by hand', () => {
    const derived = enableDerive(red)
    const manual = disableDerive(derived)
    expect(manual.mode).toBe('manual')
    expect(manual.derive).toBeUndefined()
    expect(manual.stops).toEqual(derived.stops)
    expect(setStop(manual, 0, '#000000').stops[0]).toBe('#000000')
  })

  it('does not let you edit single stops while derived', () => {
    expect(() => setStop(enableDerive(red), 0, '#000000')).toThrow(/Switch off/)
    expect(() => addStop(enableDerive(red))).toThrow(/Switch off/)
    expect(() => updateDerive(red, { lighter: 0.2 })).toThrow(/Switch on/)
  })
})

describe('shareable link', () => {
  const page = 'https://halo.example/app/?old=1#/swatches'

  it('carries the palette and canvas base, and reads them back', () => {
    for (const palette of [
      red,
      enableDerive(red),
      createPalette('Café ☕ glow', ['#000000', '#FFFFFF']),
    ]) {
      const url = buildShareUrl(page, palette, 'light')
      expect(url.startsWith('https://halo.example/app/?')).toBe(true)
      expect(url).not.toContain('#')
      expect(url).not.toContain('old=1')
      const read = readShareParams(new URL(url).search)
      expect(read).toEqual({ palette, canvasBase: 'light', error: null })
    }
  })

  it('has a token that is URL-safe and short', () => {
    const token = encodePaletteToken(enableDerive(red))
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(token.length).toBeLessThan(400)
    expect(decodePaletteToken(token)).toEqual(enableDerive(red))
  })

  it('gives the same link every time for the same palette', () => {
    expect(buildShareUrl(page, red, 'dark')).toBe(buildShareUrl(page, red, 'dark'))
  })

  it('reports a damaged palette instead of crashing, and still reads the base', () => {
    const bad = readShareParams('?palette=%%%&base=dark')
    expect(bad.palette).toBeNull()
    expect(bad.canvasBase).toBe('dark')
    expect(bad.error).toMatch(/can't be read/)

    const notJson = readShareParams(`?palette=${btoa('hello').replace(/=+$/, '')}`)
    expect(notJson.palette).toBeNull()
    expect(notJson.error).toMatch(/valid JSON/)

    const tooLong = readShareParams(`?palette=${'A'.repeat(5000)}`)
    expect(tooLong.error).toMatch(/can't be read/)
  })

  it('refuses a link whose palette breaks the rules', () => {
    const sneaky = btoa(
      JSON.stringify({ version: 1, stops: ['#FF0000', 'cmyk(0,1,1,0)'] }),
    )
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '')
    const read = readShareParams(`?palette=${sneaky}`)
    expect(read.palette).toBeNull()
    expect(read.error).toMatch(/Stop 2/)
  })

  it('has nothing to read when the link has no palette', () => {
    expect(readShareParams('')).toEqual({ palette: null, canvasBase: null, error: null })
    expect(readShareParams('?base=light')).toEqual({
      palette: null,
      canvasBase: 'light',
      error: null,
    })
    expect(readShareParams('?base=purple').canvasBase).toBeNull()
  })
})

describe('reordering stops', () => {
  const five = createPalette('Five', [
    '#111111',
    '#222222',
    '#333333',
    '#444444',
    '#555555',
  ])

  it('holds up to 5 stops', () => {
    expect(five.stops).toHaveLength(5)
    expect(addStop(five).stops).toHaveLength(5)
  })

  it('moves a stop and shifts the others', () => {
    expect(moveStop(five, 0, 2).stops).toEqual([
      '#222222',
      '#333333',
      '#111111',
      '#444444',
      '#555555',
    ])
    expect(moveStop(five, 4, 1).stops).toEqual([
      '#111111',
      '#555555',
      '#222222',
      '#333333',
      '#444444',
    ])
    expect(moveStop(five, 2, 2)).toBe(five)
  })

  it('tracks where each old stop number lands, so a shape keeps its color', () => {
    for (const [from, to] of [
      [0, 3],
      [3, 0],
      [1, 4],
    ]) {
      const moved = moveStop(five, from, to).stops
      for (let i = 0; i < 5; i++) {
        expect(moved[stopIndexAfterMove(i, from, to)]).toBe(five.stops[i])
      }
    }
  })
})
