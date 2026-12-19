import { toHex } from './color'
import type { ImportedColor } from './types'

/**
 * Colors typed or pasted as text: "#F6333F, 941F26 #fff", one per line, rgb(1 2 3)...
 * Anything that is not a screen color is skipped and counted in `skipped`.
 */
export function parseHexList(text: string): {
  colors: ImportedColor[]
  skipped: string[]
} {
  const colors: ImportedColor[] = []
  const skipped: string[] = []
  // Keep rgb()/hsl() together; otherwise split on commas, spaces and newlines.
  const pieces = text.match(/[a-z-]+\([^)]*\)|[^\s,;]+/gi) ?? []
  for (const piece of pieces) {
    const bare = /^[0-9a-f]{3}$|^[0-9a-f]{6}$|^[0-9a-f]{8}$/i.test(piece)
      ? `#${piece}`
      : piece
    const hex = toHex(bare)
    if (hex) colors.push({ hex, path: [], mode: null, source: 'Pasted colors' })
    else skipped.push(piece)
  }
  return { colors, skipped }
}
