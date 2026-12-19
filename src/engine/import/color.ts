import { clampChroma, converter, formatHex, parse } from 'culori'

const toRgb = converter('rgb')

/**
 * Any screen color written as CSS (hex, rgb(), hsl(), oklch(), names...) to "#RRGGBB".
 * Null for anything that is not a visible color: none, currentColor, url(...), CMYK and
 * fully transparent colors. Alpha is ignored for everything else.
 */
export function toHex(text: string): string | null {
  const value = text.trim()
  if (!value || /^(none|transparent|currentcolor|inherit|initial|unset)$/i.test(value)) {
    return null
  }
  if (/^url\(/i.test(value) || /cmyk/i.test(value)) return null
  const parsed = parse(value)
  if (!parsed) return null
  if (parsed.alpha !== undefined && parsed.alpha < 0.02) return null
  const color = parsed.mode === 'rgb' ? parsed : clampChroma(parsed, 'oklch')
  const rgb = toRgb(color)
  if (!rgb) return null
  const hex = formatHex(rgb)
  return hex ? hex.toUpperCase() : null
}
