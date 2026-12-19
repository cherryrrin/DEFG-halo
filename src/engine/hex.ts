// Screen colors only: hex and RGB. No CMYK, no color names.

export type Rgb = [r: number, g: number, b: number]

/** Read a hex color (#F6333F, F6333F or #f33) as "#RRGGBB" in capitals. Null if it isn't one. */
export function parseHex(text: string): string | null {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim())
  if (!match) return null
  const digits =
    match[1].length === 3 ? [...match[1]].map((d) => d + d).join('') : match[1]
  return `#${digits.toUpperCase()}`
}

export function hexToRgb(hex: string): Rgb {
  const parsed = parseHex(hex)
  if (!parsed) throw new Error(`"${hex}" is not a hex color.`)
  return [1, 3, 5].map((i) => parseInt(parsed.slice(i, i + 2), 16)) as Rgb
}

export function rgbToHex([r, g, b]: Rgb): string {
  return `#${[r, g, b]
    .map((channel) => Math.round(Math.min(255, Math.max(0, channel))))
    .map((channel) => channel.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`
}
