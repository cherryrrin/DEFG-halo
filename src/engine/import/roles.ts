import { converter } from 'culori'
import { parseHex } from '../hex'

const toOklch = converter('oklch')

export type CanvasBase = 'dark' | 'light'

export interface Roles {
  base: string
  accent: string
  highlight: string
}

interface Info {
  hex: string
  l: number
  c: number
}

function info(hex: string): Info {
  const parsed = parseHex(hex)
  const color = parsed ? toOklch(parsed) : undefined
  return { hex: parsed ?? hex, l: color?.l ?? 0, c: color?.c ?? 0 }
}

/**
 * Give the colors their jobs:
 * - accent: the most saturated color
 * - highlight: the lightest vibrant color (a color with at least 40% of the top chroma)
 * - base: a quiet (low chroma) color, the darkest on a dark canvas and the lightest on a
 *   light one, so it settles into the canvas
 * Each color is used once. With fewer than 3 colors you get fewer roles (null).
 */
export function assignRoles(
  hexes: string[],
  canvasBase: CanvasBase,
): { base: string | null; accent: string | null; highlight: string | null } {
  const all = [...new Map(hexes.map((h) => [info(h).hex, info(h)])).values()]
  if (all.length === 0) return { base: null, accent: null, highlight: null }

  const used = new Set<string>()
  const take = (item: Info | undefined) => {
    if (item) used.add(item.hex)
    return item?.hex ?? null
  }
  const free = () => all.filter((i) => !used.has(i.hex))

  const accent = take([...all].sort((x, y) => y.c - x.c || x.hex.localeCompare(y.hex))[0])
  const topChroma = info(accent!).c

  const vibrant = free().filter((i) => i.c >= Math.max(0.04, topChroma * 0.4))
  const highlight = take(
    (vibrant.length ? vibrant : free()).sort(
      (x, y) => y.l - x.l || x.hex.localeCompare(y.hex),
    )[0],
  )

  const rest = free()
  const quietLimit = Math.max(0.05, topChroma * 0.35)
  const quiet = rest.filter((i) => i.c <= quietLimit)
  const pool = quiet.length ? quiet : rest
  const byLightness = pool.sort((x, y) =>
    canvasBase === 'dark'
      ? x.l - y.l || x.hex.localeCompare(y.hex)
      : y.l - x.l || x.hex.localeCompare(y.hex),
  )
  const base = take(byLightness[0])
  return { base, accent, highlight }
}

/** The stops for the gradient, from the shape outward: base, accent, highlight. */
export function autoPalette(
  hexes: string[],
  canvasBase: CanvasBase,
): { stops: string[]; roles: ReturnType<typeof assignRoles> } {
  const roles = assignRoles(hexes, canvasBase)
  const stops = [roles.base, roles.accent, roles.highlight].filter(
    (s): s is string => s !== null,
  )
  return { stops, roles }
}

const toOklab = converter('oklab')
/** Two colors closer than this (in OKLab) look the same on screen; don't use both. */
const DISTINCT = 0.08

function distance(a: string, b: string): number {
  const x = toOklab(a)
  const y = toOklab(b)
  if (!x || !y) return 0
  return Math.hypot(x.l - y.l, x.a - y.a, x.b - y.b)
}

/**
 * The best 3 to 5 colors of an import, from the center of a shape to its edge. The three
 * roles (base, accent, highlight) come first; up to two more colors are added when the source
 * has colors that look clearly different from those. The extras sit between base and accent,
 * from quietest to most colorful. Fewer than 3 distinct colors gives fewer.
 */
export function bestColors(hexes: string[], canvasBase: CanvasBase, max = 5): string[] {
  const { stops, roles } = autoPalette(hexes, canvasBase)
  if (stops.length < 3 || max <= 3) return stops.slice(0, Math.max(2, max))
  const pool = [...new Set(hexes.map((h) => info(h).hex))].filter(
    (h) => !stops.includes(h),
  )
  const chosen = [...stops]
  const extras: string[] = []
  while (chosen.length < max && pool.length > 0) {
    let best: { hex: string; gap: number } | null = null
    for (const hex of pool) {
      const gap = Math.min(...chosen.map((c) => distance(hex, c)))
      if (!best || gap > best.gap || (gap === best.gap && hex < best.hex)) {
        best = { hex, gap }
      }
    }
    if (!best || best.gap < DISTINCT) break
    chosen.push(best.hex)
    extras.push(best.hex)
    pool.splice(pool.indexOf(best.hex), 1)
  }
  extras.sort((x, y) => info(x).c - info(y).c || x.localeCompare(y))
  return [roles.base!, ...extras, roles.accent!, roles.highlight!]
}
