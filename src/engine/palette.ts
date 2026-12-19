import { DEFAULT_DERIVE, MAX_STOPS, MIN_STOPS, buildRamp, deriveStops } from './color'
import type { DeriveAmounts } from './color'
import { parseHex, rgbToHex } from './hex'

// A palette is the gradient's colors: 2 to 5 stops, either picked one by one ("manual")
// or made from one chosen color ("derived"). It saves to a small JSON file and travels
// in the shareable link. Hex only: there is no CMYK anywhere.
//
// Stops are always stored as real hex colors, even for a derived palette, so a saved
// palette looks the same forever even if the derive recipe changes later.

export const PALETTE_VERSION = 1

export type CanvasBase = 'dark' | 'light'
export type PaletteMode = 'manual' | 'derived'

export interface DeriveSettings extends DeriveAmounts {
  /** The one color the other stops come from. */
  color: string
}

export interface Palette {
  version: typeof PALETTE_VERSION
  name: string
  mode: PaletteMode
  /** 2 to 5 hex colors, from the edge of the shape outward. */
  stops: string[]
  /** Only for derived palettes. */
  derive?: DeriveSettings
}

/** A problem with a palette file or link, worded for a person, not a programmer. */
export class PaletteError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PaletteError'
  }
}

// ---------- checking ----------

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hexOrThrow(value: unknown, what: string): string {
  const hex = typeof value === 'string' ? parseHex(value) : null
  if (hex) return hex
  const cmyk = typeof value === 'string' && /cmyk/i.test(value)
  throw new PaletteError(
    `${what} isn't a hex color like #F6333F${cmyk ? ' (CMYK is not supported)' : ''}.`,
  )
}

function amountOrThrow(value: unknown, what: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
    throw new PaletteError(`${what} must be a number from 0 to 1.`)
  }
  return value
}

/** Check anything that claims to be a palette and return a clean one. Throws PaletteError. */
export function validatePalette(input: unknown): Palette {
  if (!isObject(input)) throw new PaletteError("That isn't a palette.")

  if (input.version !== PALETTE_VERSION) {
    throw new PaletteError(
      `This palette is saved in a format I don't know (version ${String(input.version)}). I read version ${PALETTE_VERSION}.`,
    )
  }

  const name =
    typeof input.name === 'string' && input.name.trim()
      ? input.name.trim().slice(0, 60)
      : 'Untitled palette'

  const mode = input.mode === undefined ? 'manual' : input.mode
  if (mode !== 'manual' && mode !== 'derived') {
    throw new PaletteError(
      `The palette mode must be "manual" or "derived", not "${String(mode)}".`,
    )
  }

  if (!Array.isArray(input.stops))
    throw new PaletteError('The palette has no list of stops.')
  if (input.stops.length < MIN_STOPS || input.stops.length > MAX_STOPS) {
    throw new PaletteError(
      `A palette needs ${MIN_STOPS} to ${MAX_STOPS} colors; this one has ${input.stops.length}.`,
    )
  }
  const stops = input.stops.map((stop, i) => hexOrThrow(stop, `Stop ${i + 1}`))

  if (mode === 'manual') return { version: PALETTE_VERSION, name, mode, stops }

  if (stops.length !== 3) throw new PaletteError('A derived palette has exactly 3 stops.')
  if (!isObject(input.derive)) {
    throw new PaletteError('A derived palette needs its "derive" settings.')
  }
  return {
    version: PALETTE_VERSION,
    name,
    mode,
    stops,
    derive: {
      color: hexOrThrow(input.derive.color, 'The derive color'),
      lighter: amountOrThrow(input.derive.lighter, '"lighter"'),
      deeper: amountOrThrow(input.derive.deeper, '"deeper"'),
    },
  }
}

// ---------- files ----------

export function parsePaletteJson(text: string): Palette {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new PaletteError("That file isn't valid JSON.")
  }
  return validatePalette(data)
}

/** The text of a palette file. Key order is fixed so saved files diff cleanly. */
export function serializePalette(palette: Palette): string {
  const ordered: Record<string, unknown> = {
    version: palette.version,
    name: palette.name,
    mode: palette.mode,
    stops: palette.stops,
  }
  if (palette.derive) {
    ordered.derive = {
      color: palette.derive.color,
      lighter: palette.derive.lighter,
      deeper: palette.derive.deeper,
    }
  }
  return JSON.stringify(ordered, null, 2) + '\n'
}

export function paletteFileName(palette: Palette): string {
  const slug = palette.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `${slug || 'palette'}.json`
}

// ---------- the shareable link ----------

const MAX_TOKEN_LENGTH = 2000

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(token: string): string {
  const base64 = token.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4))
  return new TextDecoder('utf-8', { fatal: true }).decode(
    Uint8Array.from(binary, (char) => char.charCodeAt(0)),
  )
}

export function encodePaletteToken(palette: Palette): string {
  return toBase64Url(JSON.stringify(JSON.parse(serializePalette(palette))))
}

export function decodePaletteToken(token: string): Palette {
  if (token.length > MAX_TOKEN_LENGTH || !/^[A-Za-z0-9_-]+$/.test(token)) {
    throw new PaletteError("The palette in this link can't be read.")
  }
  let text: string
  try {
    text = fromBase64Url(token)
  } catch {
    throw new PaletteError("The palette in this link can't be read.")
  }
  return parsePaletteJson(text)
}

/** The address to share: this page plus the palette and the canvas base. */
export function buildShareUrl(
  pageUrl: string,
  palette: Palette,
  canvasBase: CanvasBase,
): string {
  const url = new URL(pageUrl)
  url.hash = ''
  url.search = ''
  url.searchParams.set('palette', encodePaletteToken(palette))
  url.searchParams.set('base', canvasBase)
  return url.toString()
}

export interface ShareParams {
  palette: Palette | null
  canvasBase: CanvasBase | null
  /** Set when the link had a palette that couldn't be read. */
  error: string | null
}

/** Read the palette and canvas base out of a page's query string (`location.search`). */
export function readShareParams(search: string): ShareParams {
  const params = new URLSearchParams(search)
  const base = params.get('base')
  const canvasBase = base === 'dark' || base === 'light' ? base : null
  const token = params.get('palette')
  if (token === null) return { palette: null, canvasBase, error: null }
  try {
    return { palette: decodePaletteToken(token), canvasBase, error: null }
  } catch (error) {
    return {
      palette: null,
      canvasBase,
      error:
        error instanceof PaletteError
          ? error.message
          : "The palette in this link can't be read.",
    }
  }
}

// ---------- editing ----------

export function createPalette(name: string, stops: string[]): Palette {
  return validatePalette({ version: PALETTE_VERSION, name, mode: 'manual', stops })
}

function requireManual(palette: Palette, action: string) {
  if (palette.mode !== 'manual') {
    throw new PaletteError(`Switch off "derive from one color" before you ${action}.`)
  }
}

export function renamePalette(palette: Palette, name: string): Palette {
  return { ...palette, name: name.slice(0, 60) }
}

export function setStop(palette: Palette, index: number, hex: string): Palette {
  requireManual(palette, 'change a stop')
  if (index < 0 || index >= palette.stops.length)
    throw new PaletteError('There is no such stop.')
  const color = hexOrThrow(hex, `Stop ${index + 1}`)
  return {
    ...palette,
    stops: palette.stops.map((stop, i) => (i === index ? color : stop)),
  }
}

/** Add a stop (up to 5): a blend of the last two, placed before the last. */
export function addStop(palette: Palette): Palette {
  requireManual(palette, 'add a stop')
  if (palette.stops.length >= MAX_STOPS) return palette
  const last = palette.stops.at(-1)!
  const beforeLast = palette.stops.at(-2)!
  const [r, g, b] = buildRamp([beforeLast, last], 3)[1]
  const middle = rgbToHex([r * 255, g * 255, b * 255])
  return { ...palette, stops: [...palette.stops.slice(0, -1), middle, last] }
}

/** Move the stop at `from` so it ends up at `to` (the others shift to make room). */
export function moveStop(palette: Palette, from: number, to: number): Palette {
  requireManual(palette, 'reorder the stops')
  const n = palette.stops.length
  if (from < 0 || from >= n || to < 0 || to >= n)
    throw new PaletteError('There is no such stop.')
  if (from === to) return palette
  const stops = [...palette.stops]
  const [moved] = stops.splice(from, 1)
  stops.splice(to, 0, moved)
  return { ...palette, stops }
}

/** Where a stop number lands after `moveStop(from, to)`, so a shape keeps its color. */
export function stopIndexAfterMove(index: number, from: number, to: number): number {
  if (index === from) return to
  if (from < to && index > from && index <= to) return index - 1
  if (from > to && index >= to && index < from) return index + 1
  return index
}

/** Remove a stop (down to 2). */
export function removeStop(palette: Palette, index: number): Palette {
  requireManual(palette, 'remove a stop')
  if (palette.stops.length <= MIN_STOPS) return palette
  if (index < 0 || index >= palette.stops.length)
    throw new PaletteError('There is no such stop.')
  return { ...palette, stops: palette.stops.filter((_, i) => i !== index) }
}

/** Switch to a derived palette, starting from the middle (accent) stop's color. */
export function enableDerive(palette: Palette): Palette {
  if (palette.mode === 'derived') return palette
  const color = palette.stops[1] ?? palette.stops[0]
  const derive: DeriveSettings = { color, ...DEFAULT_DERIVE }
  return { ...palette, mode: 'derived', stops: deriveStops(color, derive), derive }
}

export function updateDerive(palette: Palette, patch: Partial<DeriveSettings>): Palette {
  if (palette.mode !== 'derived' || !palette.derive) {
    throw new PaletteError('Switch on "derive from one color" first.')
  }
  const derive: DeriveSettings = {
    color:
      patch.color === undefined
        ? palette.derive.color
        : hexOrThrow(patch.color, 'The derive color'),
    lighter:
      patch.lighter === undefined
        ? palette.derive.lighter
        : amountOrThrow(patch.lighter, '"lighter"'),
    deeper:
      patch.deeper === undefined
        ? palette.derive.deeper
        : amountOrThrow(patch.deeper, '"deeper"'),
  }
  return { ...palette, stops: deriveStops(derive.color, derive), derive }
}

/** Keep the three derived stops as they are, and let each be edited by hand. */
export function disableDerive(palette: Palette): Palette {
  if (palette.mode !== 'derived') return palette
  return {
    version: palette.version,
    name: palette.name,
    mode: 'manual',
    stops: palette.stops,
  }
}
