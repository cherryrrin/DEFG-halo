import { toHex } from './color'
import type { ImportedColor } from './types'

interface Rule {
  /** At-rules we are inside, e.g. "@media (prefers-color-scheme: dark)". */
  context: string
  selector: string
  body: string
}

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '')
}

/** A small brace-aware reader: rules, with the @media/@supports/@layer they sit in. */
function readRules(css: string, context = ''): Rule[] {
  const rules: Rule[] = []
  let i = 0
  let start = 0
  while (i < css.length) {
    const ch = css[i]
    if (ch === ';') {
      // A statement such as @import. It starts a new prelude.
      start = i + 1
    } else if (ch === '{') {
      let depth = 1
      let j = i + 1
      while (j < css.length && depth > 0) {
        if (css[j] === '{') depth++
        else if (css[j] === '}') depth--
        j++
      }
      const prelude = css.slice(start, i).trim()
      const body = css.slice(i + 1, j - 1)
      if (/^@(media|supports|layer|container)/i.test(prelude)) {
        rules.push(...readRules(body, `${context} ${prelude}`.trim()))
      } else if (prelude && !prelude.startsWith('@')) {
        rules.push({ context, selector: prelude, body })
      }
      i = j
      start = j
      continue
    }
    i++
  }
  return rules
}

/** Which mode a rule belongs to: null for :root and friends, else Light/Dark or the selector. */
function modeOf(rule: Rule): string | null {
  const where = `${rule.context} ${rule.selector}`
  if (/dark/i.test(where)) return 'Dark'
  if (/light/i.test(where)) return 'Light'
  if (/^(:root|html|\*|body)$/i.test(rule.selector.trim())) return null
  return rule.selector.trim()
}

/** shadcn-style "222 47% 11%" channel triples become hsl(...). */
function normalise(value: string): string {
  return /^\d+(\.\d+)?(deg)?\s+\d+(\.\d+)?%\s+\d+(\.\d+)?%$/.test(value.trim())
    ? `hsl(${value.trim()})`
    : value
}

/**
 * Colors in CSS custom properties (--brand-red: #F00;), with var(--other) references
 * followed to a real color. Rules inside .dark, [data-theme=dark] or prefers-color-scheme
 * dark become the Dark mode; everything else is shared.
 */
export function parseCssColors(css: string, source = 'CSS'): ImportedColor[] {
  const rules = readRules(stripComments(css))
  const declared: { rule: Rule; name: string; value: string }[] = []
  for (const rule of rules) {
    for (const m of rule.body.matchAll(/(--[\w-]+)\s*:\s*([^;]+?)\s*(?:;|$)/g)) {
      declared.push({ rule, name: m[1], value: m[2] })
    }
  }

  const lookup = (name: string, rule: Rule): string | undefined => {
    const mode = modeOf(rule)
    const same = declared.filter((d) => d.name === name)
    return (
      same.find((d) => d.rule === rule) ??
      same.find((d) => modeOf(d.rule) === mode) ??
      same.find((d) => modeOf(d.rule) === null) ??
      same[0]
    )?.value
  }

  const resolve = (value: string, rule: Rule, depth = 0): string | null => {
    if (depth > 12) return null
    const ref = /^var\(\s*(--[\w-]+)\s*(?:,\s*([^)]*))?\)$/.exec(value.trim())
    if (ref) {
      const next = lookup(ref[1], rule)
      if (next !== undefined) return resolve(next, rule, depth + 1)
      return ref[2] ? resolve(ref[2], rule, depth + 1) : null
    }
    // hsl(var(--h) ...) and other mixed forms: replace inner vars, then parse.
    const inner = value.replace(
      /var\(\s*(--[\w-]+)\s*(?:,\s*[^)]*)?\)/g,
      (_, n: string) => {
        const found = lookup(n, rule)
        if (found === undefined) return ''
        // A plain value (a channel triple like 222 47% 11%) is pasted in as it is.
        return /^var\(/.test(found.trim())
          ? (resolve(found, rule, depth + 1) ?? found)
          : found
      },
    )
    return toHex(normalise(inner))
  }

  const seen = new Set<string>()
  const colors: ImportedColor[] = []
  for (const d of declared) {
    const hex = resolve(d.value, d.rule)
    if (!hex) continue
    const mode = modeOf(d.rule)
    const key = `${d.name}|${mode}`
    if (seen.has(key)) continue
    seen.add(key)
    const path = d.name
      .replace(/^--/, '')
      .split(/[-_/]+/)
      .filter(Boolean)
    colors.push({ hex, path, mode, source })
  }
  return colors
}
