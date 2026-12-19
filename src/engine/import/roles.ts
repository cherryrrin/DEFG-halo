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
