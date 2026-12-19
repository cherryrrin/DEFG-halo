// Seeded randomness. Everything random in a picture comes from the recipe's seed through
// these functions: never Math.random(), never the clock.

/** Scramble a 32-bit whole number so nearby inputs give unrelated outputs. */
export function mix32(value: number): number {
  let x = value >>> 0
  x ^= x >>> 16
  x = Math.imul(x, 0x7feb352d)
  x ^= x >>> 15
  x = Math.imul(x, 0x846ca68b)
  x ^= x >>> 16
  return x >>> 0
}

/**
 * A separate seed for each purpose (warp, grain, ...), so changing one never shifts the
 * others. The result fits in 31 bits so it passes to the shader safely.
 */
export function subSeed(seed: number, purpose: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < purpose.length; i++) {
    h ^= purpose.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return mix32(h ^ mix32(seed)) & 0x7fffffff
}

/** A small seeded generator for the interface (for example the "New seed" button). */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
