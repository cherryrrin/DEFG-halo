import { clampChroma, converter, formatHex } from 'culori'

// Finding the main colors of a picture. Deterministic: no random starting points, so the
// same pixels always give the same swatches.

const toOklab = converter('oklab')
const toRgb = converter('rgb')

export interface Swatch {
  hex: string
  /** This color's share of the picture's colorful weight, 0 to 1. */
  weight: number
}

export interface ClusterOptions {
  /** Most swatches to return. Default 8. */
  max?: number
  /** Fewest swatches to aim for. Default 5. */
  min?: number
}

interface Point {
  L: number
  a: number
  b: number
  w: number
}

const dist = (
  p: { L: number; a: number; b: number },
  q: { L: number; a: number; b: number },
) => Math.hypot(p.L - q.L, p.a - q.a, p.b - q.b)

/**
 * Pixels are RGBA bytes (already scaled down). Each pixel counts in proportion to how
 * colorful it is, so a big dull background does not take over: a grey wall counts for a
 * fraction of what the same area of red does.
 */
export function extractPalette(
  rgba: Uint8ClampedArray | Uint8Array,
  options: ClusterOptions = {},
): Swatch[] {
  const max = options.max ?? 8
  const min = Math.min(options.min ?? 5, max)

  const points: Point[] = []
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue
    const lab = toOklab({
      mode: 'rgb',
      r: rgba[i] / 255,
      g: rgba[i + 1] / 255,
      b: rgba[i + 2] / 255,
    })
    if (!lab) continue
    const chroma = Math.hypot(lab.a, lab.b)
    // 0.04 keeps pure greys alive (a black-and-white picture still gives swatches).
    const w = 0.04 + Math.min(1, chroma / 0.2) ** 1.5
    points.push({ L: lab.l, a: lab.a, b: lab.b, w })
  }
  if (points.length === 0) return []

  // Start from the heaviest point, then repeatedly the point farthest from the centers.
  const k = Math.min(12, points.length)
  const centers: Point[] = []
  let first = points[0]
  for (const p of points) if (p.w > first.w) first = p
  centers.push({ ...first })
  while (centers.length < k) {
    let best = -1
    let bestScore = 0
    for (let i = 0; i < points.length; i++) {
      const p = points[i]
      let nearest = Infinity
      for (const c of centers) nearest = Math.min(nearest, dist(p, c))
      const score = nearest * Math.sqrt(p.w)
      if (score > bestScore) {
        bestScore = score
        best = i
      }
    }
    if (best < 0 || bestScore < 1e-4) break
    centers.push({ ...points[best] })
  }

  // A fixed number of weighted k-means rounds.
  const assign = new Int32Array(points.length)
  for (let round = 0; round < 12; round++) {
    for (let i = 0; i < points.length; i++) {
      let bestC = 0
      let bestD = Infinity
      for (let c = 0; c < centers.length; c++) {
        const d = dist(points[i], centers[c])
        if (d < bestD) {
          bestD = d
          bestC = c
        }
      }
      assign[i] = bestC
    }
    const sums = centers.map(() => ({ L: 0, a: 0, b: 0, w: 0 }))
    points.forEach((p, i) => {
      const s = sums[assign[i]]
      s.L += p.L * p.w
      s.a += p.a * p.w
      s.b += p.b * p.w
      s.w += p.w
    })
    sums.forEach((s, c) => {
      if (s.w > 0) centers[c] = { L: s.L / s.w, a: s.a / s.w, b: s.b / s.w, w: s.w }
      else centers[c].w = 0
    })
  }

  let clusters = centers.filter((c) => c.w > 0)
  const merge = (threshold: number) => {
    const list = [...clusters].sort((x, y) => y.w - x.w)
    for (let again = true; again;) {
      again = false
      outer: for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          if (dist(list[i], list[j]) < threshold) {
            const a = list[i]
            const b = list[j]
            const w = a.w + b.w
            list[i] = {
              L: (a.L * a.w + b.L * b.w) / w,
              a: (a.a * a.w + b.a * b.w) / w,
              b: (a.b * a.w + b.b * b.w) / w,
              w,
            }
            list.splice(j, 1)
            again = true
            break outer
          }
        }
      }
    }
    return list.sort((x, y) => y.w - x.w)
  }
  // Merge near-duplicates; if that leaves too few, merge less.
  let merged = merge(0.07)
  if (merged.length < min) merged = merge(0.035)
  if (merged.length < min) merged = merge(0.015)
  clusters = merged

  // Drop crumbs (under 1.5% of the weight) but keep at least `min` when we have them.
  const total = clusters.reduce((s, c) => s + c.w, 0)
  let kept = clusters.filter((c) => c.w / total >= 0.015)
  if (kept.length < Math.min(min, clusters.length))
    kept = clusters.slice(0, Math.min(min, clusters.length))
  kept = kept.slice(0, max)
  const keptTotal = kept.reduce((s, c) => s + c.w, 0)

  return kept.map((c) => {
    const rgb = toRgb(clampChroma({ mode: 'oklab', l: c.L, a: c.a, b: c.b }, 'oklch'))
    return { hex: (formatHex(rgb) ?? '#000000').toUpperCase(), weight: c.w / keptTotal }
  })
}
