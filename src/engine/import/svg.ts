import { toHex } from './color'
import type { ImportedColor } from './types'

const PROPERTIES = 'fill|stroke|stop-color|flood-color|lighting-color'

/**
 * Colors an SVG paints with: fill and stroke (plus gradient stops), from attributes,
 * style="" and <style> blocks. Read as text, never inserted into the page, so scripts in
 * a file can't run. Most-used colors come first.
 */
export function parseSvgColors(text: string, source = 'SVG'): ImportedColor[] {
  const counts = new Map<string, number>()
  const count = (value: string) => {
    const hex = toHex(value.replace(/!important/i, ''))
    if (hex) counts.set(hex, (counts.get(hex) ?? 0) + 1)
  }
  const attribute = new RegExp(
    `\\b(?:${PROPERTIES})\\s*=\\s*"([^"]*)"|\\b(?:${PROPERTIES})\\s*=\\s*'([^']*)'`,
    'gi',
  )
  for (const m of text.matchAll(attribute)) count(m[1] ?? m[2])
  // style="fill:#f00" and <style> rules: property: value;
  const declaration = new RegExp(
    `(?:^|[;{\\s"'])(?:${PROPERTIES})\\s*:\\s*([^;}"']+)`,
    'gi',
  )
  for (const m of text.matchAll(declaration)) count(m[1])

  const total = [...counts.values()].reduce((a, b) => a + b, 0) || 1
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([hex, n]) => ({ hex, path: [], mode: null, source, weight: n / total }))
}
