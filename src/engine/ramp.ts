import { clampChroma, converter, type Oklch } from 'culori'
import { hexToRgb, parseHex, rgbToHex } from './hex'

// A glow ramp: the colors of one shape's glow from the core (0%) to the outer fade (100%).
// Modeled on a design tool's gradient editor: 2 to 8 stops, each with a position, a color
// and an opacity. A stop's color is either linked to a palette color (so palette changes
// reach it) or a custom color of its own. Everything here is pure: same ramp in, same
// numbers out.

export const MIN_RAMP_STOPS = 2
export const MAX_RAMP_STOPS = 8

/** How many samples the shader gets to look up along a ramp. */
export const RAMP_SAMPLES = 256

export type RampSpace = 'oklch' | 'srgb'

export interface RampStop {
  /** 0 (core) to 1 (outer fade). */
  position: number
  /** 0 (transparent) to 1 (solid). */
  opacity: number
  /** Index of the palette color this stop follows, or null for a custom color. */
  link: number | null
  /** The custom color. For a linked stop it only remembers the last color it had. */
  color: string
  /** Where this stop meets the next one: 0.5 = halfway. Unused on the last stop. */
  midpoint: number
}

export interface Ramp {
  /** What the colors are mixed in. */
  space: RampSpace
  /** Always sorted by position. */
  stops: RampStop[]
}

export const MIDPOINT_RANGE = [0.05, 0.95] as const

const oklchConverter = converter('oklch')
const oklabConverter = converter('oklab')
const rgbConverter = converter('rgb')
// The colors here are always valid, so the converters always answer.
const toOklch = (c: string) => oklchConverter(c)!
const toOklab = (c: string) => oklabConverter(c)!

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6
const round4 = (v: number) => Math.round(v * 10000) / 10000

export function createRampStop(patch: Partial<RampStop> = {}): RampStop {
  return {
    position: 0,
    opacity: 1,
    link: null,
    color: '#FFFFFF',
    midpoint: 0.5,
    ...patch,
  }
}

/** The ramp every shape starts with: the palette colors, evenly spaced and fully solid. */
export function rampFromPalette(palette: readonly string[] | number): Ramp {
  const colors =
    typeof palette === 'number'
      ? Array.from({ length: palette }, () => '#FFFFFF')
      : palette
  const n = Math.max(MIN_RAMP_STOPS, colors.length)
  return {
    space: 'oklch',
    stops: Array.from({ length: n }, (_, i) =>
      createRampStop({
        position: round4(i / (n - 1)),
        link: i,
        color: colors[Math.min(i, colors.length - 1)] ?? '#FFFFFF',
      }),
    ),
  }
}

/** A flat ramp: one palette color from the core to the outer fade (the glow still fades out). */
export function rampFromColor(index: number, hex: string): Ramp {
  return {
    space: 'oklch',
    stops: [
      createRampStop({ position: 0, link: index, color: hex }),
      createRampStop({ position: 1, link: index, color: hex }),
    ],
  }
}

/** True while a ramp is still exactly "the palette, evenly spaced" (nothing edited yet). */
export function isPaletteRamp(ramp: Ramp, paletteSize: number): boolean {
  const n = Math.max(MIN_RAMP_STOPS, paletteSize)
  return (
    ramp.space === 'oklch' &&
    ramp.stops.length === n &&
    ramp.stops.every(
      (s, i) =>
        s.link === i &&
        s.opacity === 1 &&
        near(s.midpoint, 0.5) &&
        near(s.position, round4(i / (n - 1))),
    )
  )
}

/** An older recipe's palette color setting, as a ramp: the whole palette, or one derived color. */
export function rampFromLegacyColor(
  color: number | null | undefined,
  palette: readonly string[],
  derived: (hex: string) => readonly string[],
): Ramp {
  if (typeof color !== 'number' || !Number.isFinite(color) || color >= palette.length) {
    return rampFromPalette(palette)
  }
  const colors = derived(palette[Math.max(0, Math.round(color))])
  return {
    space: 'oklch',
    stops: colors.map((hex, i) =>
      createRampStop({ position: i / (colors.length - 1), color: hex }),
    ),
  }
}

// ---- cleaning ----

function cleanStop(input: unknown): RampStop {
  const s = (input ?? {}) as Partial<RampStop>
  const num = (v: unknown, fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) ? v : fallback
  const hex = typeof s.color === 'string' ? parseHex(s.color) : null
  return {
    position: clamp01(num(s.position, 0)),
    opacity: clamp01(num(s.opacity, 1)),
    link:
      typeof s.link === 'number' && Number.isFinite(s.link) && s.link >= 0
        ? Math.round(s.link)
        : null,
    color: hex ?? '#FFFFFF',
    midpoint: Math.min(
      MIDPOINT_RANGE[1],
      Math.max(MIDPOINT_RANGE[0], num(s.midpoint, 0.5)),
    ),
  }
}

/** Stable sort by position: stops that share a position keep their order. */
export function sortStops(stops: RampStop[]): RampStop[] {
  return stops
    .map((stop, i) => ({ stop, i }))
    .sort((a, b) => a.stop.position - b.stop.position || a.i - b.i)
    .map((entry) => entry.stop)
}

/** Fill in anything missing and pull every number into range. Always 2 to 8 sorted stops. */
export function clampRamp(input: unknown, fallback: Ramp): Ramp {
  const r = input as Partial<Ramp> | null | undefined
  if (!r || !Array.isArray(r.stops) || r.stops.length < MIN_RAMP_STOPS) return fallback
  return {
    space: r.space === 'srgb' ? 'srgb' : 'oklch',
    stops: sortStops(r.stops.slice(0, MAX_RAMP_STOPS).map(cleanStop)),
  }
}

// ---- edits (each returns a new ramp; `index` is where the touched stop ended up) ----

export interface RampEdit {
  ramp: Ramp
  index: number
}

/** Change one stop. The stops are re-sorted, so the stop may end up at another index. */
export function setRampStop(
  ramp: Ramp,
  index: number,
  patch: Partial<RampStop>,
): RampEdit {
  const changed = cleanStop({ ...ramp.stops[index], ...patch })
  const stops = ramp.stops.map((s, i) => (i === index ? changed : s))
  const sorted = sortStops(stops)
  return { ramp: { ...ramp, stops: sorted }, index: sorted.indexOf(changed) }
}

/** Add a stop at `position`, colored like the ramp is there now. Up to 8. */
export function addRampStop(
  ramp: Ramp,
  position: number,
  palette: readonly string[],
): RampEdit {
  if (ramp.stops.length >= MAX_RAMP_STOPS) {
    return { ramp, index: 0 }
  }
  const at = clamp01(position)
  const here = sampleRamp(ramp, palette, at)
  const added = createRampStop({
    position: round4(at),
    opacity: round4(here.alpha),
    color: here.hex,
  })
  const sorted = sortStops([...ramp.stops, added])
  return { ramp: { ...ramp, stops: sorted }, index: sorted.indexOf(added) }
}

/** Remove a stop (never below 2). */
export function removeRampStop(ramp: Ramp, index: number): RampEdit {
  if (ramp.stops.length <= MIN_RAMP_STOPS || index < 0 || index >= ramp.stops.length) {
    return { ramp, index }
  }
  const stops = ramp.stops.filter((_, i) => i !== index)
  return { ramp: { ...ramp, stops }, index: Math.min(index, stops.length - 1) }
}

/** Mirror the ramp: the core color becomes the outer color. */
export function reverseRamp(ramp: Ramp): Ramp {
  const n = ramp.stops.length
  const stops = ramp.stops.map((_, k) => {
    const source = ramp.stops[n - 1 - k]
    return {
      ...source,
      position: round4(1 - source.position),
      // The segment between new stops k and k+1 is the old one between n-2-k and n-1-k, mirrored.
      midpoint: k < n - 1 ? round4(1 - ramp.stops[n - 2 - k].midpoint) : 0.5,
    }
  })
  return { ...ramp, stops }
}

/**
 * Drag a row in the stops list: the colors and opacities move to new places while every
 * position (and each segment's midpoint) stays where it is. For two neighbors that is a
 * swap.
 */
export function moveRampColors(ramp: Ramp, from: number, to: number): Ramp {
  const n = ramp.stops.length
  if (from === to || from < 0 || to < 0 || from >= n || to >= n) return ramp
  const payload = ramp.stops.map((s) => ({
    link: s.link,
    color: s.color,
    opacity: s.opacity,
  }))
  const [moved] = payload.splice(from, 1)
  payload.splice(to, 0, moved)
  return { ...ramp, stops: ramp.stops.map((s, i) => ({ ...s, ...payload[i] })) }
}

/** Where a stop number lands after `moveRampColors(from, to)`. */
export function rowAfterMove(index: number, from: number, to: number): number {
  if (index === from) return to
  if (from < to && index > from && index <= to) return index - 1
  if (from > to && index >= to && index < from) return index + 1
  return index
}

// ---- reading colors ----

interface Resolved {
  position: number
  opacity: number
  hex: string
  midpoint: number
}

/** The stops with linked colors looked up in the palette. */
export function resolveStops(ramp: Ramp, palette: readonly string[]): Resolved[] {
  return ramp.stops.map((s) => ({
    position: s.position,
    opacity: s.opacity,
    midpoint: s.midpoint,
    hex:
      s.link !== null && palette.length > 0
        ? (palette[Math.min(s.link, palette.length - 1)] ?? s.color)
        : s.color,
  }))
}

interface Lch {
  l: number
  c: number
  h: number
  /** Whether the hue means anything (greys have none). */
  hasHue: boolean
}

function lchOf(hex: string): Lch {
  const parsed = parseHex(hex) ?? '#000000'
  const { l, c = 0, h } = toOklch(parsed)
  return { l, c, h: h ?? 0, hasHue: h !== undefined && c > 1e-4 }
}

/** The weight of the second color. With alpha: premultiplied, so fading out never grays. */
function mixWeight(u: number, a0: number, a1: number): number {
  const denominator = (1 - u) * a0 + u * a1
  return denominator > 1e-6 ? (u * a1) / denominator : u
}

/** Shift where two stops meet: at u = midpoint the mix is half and half. */
function applyMidpoint(u: number, midpoint: number): number {
  if (u <= 0 || u >= 1 || near(midpoint, 0.5)) return u
  return Math.pow(u, Math.log(0.5) / Math.log(midpoint))
}

interface Segment {
  from: Resolved
  to: Resolved
  u: number
}

function segmentAt(stops: Resolved[], t: number): Segment | null {
  const first = stops[0]
  const last = stops[stops.length - 1]
  if (t <= first.position) return { from: first, to: first, u: 0 }
  if (t >= last.position) return { from: last, to: last, u: 0 }
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i]
    const b = stops[i + 1]
    if (t >= a.position && t < b.position) {
      return { from: a, to: b, u: (t - a.position) / (b.position - a.position) }
    }
  }
  return null
}

interface Sample {
  /** OKLab, in gamut. */
  lab: [number, number, number]
  alpha: number
  hex: string
}

function sampleAt(stops: Resolved[], lchs: Lch[], space: RampSpace, t: number): Sample {
  const seg = segmentAt(stops, t) ?? { from: stops[0], to: stops[0], u: 0 }
  const i0 = stops.indexOf(seg.from)
  const i1 = stops.indexOf(seg.to)
  const u = applyMidpoint(seg.u, seg.from.midpoint)
  const alpha = seg.from.opacity + (seg.to.opacity - seg.from.opacity) * u
  const w = mixWeight(u, seg.from.opacity, seg.to.opacity)

  let l: number, a: number, b: number, hexColor: string
  if (space === 'srgb') {
    const c0 = hexToRgb(seg.from.hex)
    const c1 = hexToRgb(seg.to.hex)
    const rgb = c0.map((v, k) => v + (c1[k] - v) * w) as [number, number, number]
    hexColor = rgbToHex(rgb)
    const lab = toOklab(hexColor)
    ;[l, a, b] = [lab.l, lab.a, lab.b]
  } else {
    const p = lchs[i0]
    const q = lchs[i1]
    const hue =
      p.hasHue && q.hasHue
        ? p.h + (((q.h - p.h + 540) % 360) - 180) * w
        : p.hasHue
          ? p.h
          : q.h
    const mixed = clampChroma(
      { mode: 'oklch', l: p.l + (q.l - p.l) * w, c: p.c + (q.c - p.c) * w, h: hue },
      'oklch',
    )
    const rad = ((mixed.h ?? 0) * Math.PI) / 180
    l = mixed.l
    a = (mixed.c ?? 0) * Math.cos(rad)
    b = (mixed.c ?? 0) * Math.sin(rad)
    hexColor = toHex(mixed)
  }
  return { lab: [l, a, b], alpha, hex: hexColor }
}

function toHex(color: Oklch): string {
  const rgb = rgbConverter(color)!
  return rgbToHex([rgb.r * 255, rgb.g * 255, rgb.b * 255])
}

/** The color and opacity of the ramp at `t` (0 to 1). For previews and for adding stops. */
export function sampleRamp(
  ramp: Ramp,
  palette: readonly string[],
  t: number,
): { hex: string; alpha: number } {
  const stops = resolveStops(ramp, palette)
  const s = sampleAt(
    stops,
    stops.map((r) => lchOf(r.hex)),
    ramp.space,
    clamp01(t),
  )
  return { hex: s.hex, alpha: s.alpha }
}

const cache = new Map<string, Float32Array>()

/**
 * Bake the ramp into RAMP_SAMPLES samples of [L, a, b, alpha] (OKLab, straight alpha), the
 * little lookup table the shader reads. Colors are mixed with alpha handled as
 * premultiplied, then pulled back into the range the screen can show. Cached, because a
 * moving picture asks for the same ramp every frame.
 */
export function bakeRamp(ramp: Ramp, palette: readonly string[]): Float32Array {
  const stops = resolveStops(ramp, palette)
  const key = JSON.stringify([ramp.space, stops])
  const hit = cache.get(key)
  if (hit) return hit
  const lchs = stops.map((s) => lchOf(s.hex))
  const out = new Float32Array(RAMP_SAMPLES * 4)
  for (let i = 0; i < RAMP_SAMPLES; i++) {
    const s = sampleAt(stops, lchs, ramp.space, i / (RAMP_SAMPLES - 1))
    out.set([s.lab[0], s.lab[1], s.lab[2], s.alpha], i * 4)
  }
  if (cache.size > 200) cache.clear()
  cache.set(key, out)
  return out
}

/** A few `rgba()` colors along the ramp, for drawing its bar in the interface. */
export function previewStops(
  ramp: Ramp,
  palette: readonly string[],
  count = 24,
): { position: number; css: string }[] {
  return Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1)
    const { hex, alpha } = sampleRamp(ramp, palette, t)
    const [r, g, b] = hexToRgb(hex)
    return { position: t, css: `rgba(${r}, ${g}, ${b}, ${round4(alpha)})` }
  })
}

// ---- when the palette changes ----

/** How the palette changed, so linked stops can follow. */
export type PaletteChange =
  | { kind: 'replace' }
  | { kind: 'add' }
  | { kind: 'remove'; index: number }
  | { kind: 'move'; from: number; to: number }

/**
 * Keep a ramp sensible after the palette changed.
 * - A ramp that is still "the palette, evenly spaced" follows the new palette entirely.
 * - Otherwise linked stops keep pointing at the same color: when palette colors are
 *   dragged into a new order the links follow them; a removed color's stops become custom
 *   colors (they keep the color they had).
 * Adding a color puts it before the last one, so the last color's number goes up by one.
 */
export function reconcileRamp(
  ramp: Ramp,
  oldColors: readonly string[],
  newColors: readonly string[],
  change: PaletteChange,
): Ramp {
  if (isPaletteRamp(ramp, oldColors.length)) return rampFromPalette(newColors)
  if (change.kind === 'replace') return ramp
  return {
    ...ramp,
    stops: ramp.stops.map((s) => {
      if (s.link === null) return s
      if (change.kind === 'move')
        return { ...s, link: rowAfterMove(s.link, change.from, change.to) }
      if (change.kind === 'add') {
        return s.link >= oldColors.length - 1 ? { ...s, link: s.link + 1 } : s
      }
      if (s.link === change.index) {
        return {
          ...s,
          link: null,
          color: oldColors[Math.min(s.link, oldColors.length - 1)],
        }
      }
      return s.link > change.index ? { ...s, link: s.link - 1 } : s
    }),
  }
}
