import { converter, formatHex } from 'culori'
import { toHex } from './color'
import type { ImportedColor } from './types'

// Design token JSON: Figma variable exports, W3C design tokens ($value / $type) and
// Tokens Studio ("value" / "type", with sets and themes). References like {red.500} are
// followed until a real color is found.

interface RawToken {
  path: string[]
  type?: string
  value: unknown
  /** Tokens Studio set this came from, if any. */
  set?: string
}

/** The tokens of one file in one mode (a Tokens Studio file can give several modes). */
interface TokenFile {
  source: string
  /** Figma mode / theme name, or null when the file has no mode of its own. */
  mode: string | null
  tokens: RawToken[]
}

type Json = Record<string, unknown>
const isObject = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** "Mode 1", "Default", "Value" and friends don't mean anything: treat them as no mode. */
const GENERIC_MODE = /^(mode\s*\d*|default|value|base|all|global|core)$/i

function isToken(node: Json): boolean {
  return '$value' in node || ('value' in node && 'type' in node)
}

function walk(
  node: Json,
  path: string[],
  inheritedType: string | undefined,
  set: string | undefined,
  out: RawToken[],
) {
  const groupType = (node.$type ?? node.type) as string | undefined
  const type = typeof groupType === 'string' && !isToken(node) ? groupType : inheritedType
  for (const [key, child] of Object.entries(node)) {
    if (key.startsWith('$') || !isObject(child)) continue
    if (isToken(child)) {
      out.push({
        path: [...path, key],
        type: ((child.$type ?? child.type) as string | undefined) ?? type,
        value: child.$value ?? child.value,
        set,
      })
    } else {
      walk(child, [...path, key], type, set, out)
    }
  }
}

function readSets(tree: Json): { name: string; tokens: RawToken[] }[] {
  const sets: { name: string; tokens: RawToken[] }[] = []
  for (const [name, child] of Object.entries(tree)) {
    if (name.startsWith('$') || !isObject(child)) continue
    const tokens: RawToken[] = []
    walk(child, [], undefined, name, tokens)
    sets.push({ name, tokens })
  }
  return sets
}

/** Split one parsed JSON file into token files (one per mode). */
export function readTokenJson(tree: unknown, source: string): TokenFile[] {
  if (!isObject(tree)) return []
  const extensions = isObject(tree.$extensions) ? tree.$extensions : {}
  const figmaMode = extensions['com.figma.modeName']

  // Tokens Studio: top-level keys are sets; themes choose which sets are on.
  const looksLikeStudio = '$themes' in tree || '$metadata' in tree
  if (looksLikeStudio) {
    const sets = readSets(tree)
    const themes = Array.isArray(tree.$themes) ? tree.$themes.filter(isObject) : []
    if (themes.length > 0) {
      return themes.map((theme) => {
        const chosen = isObject(theme.selectedTokenSets) ? theme.selectedTokenSets : {}
        const names = Object.keys(chosen).filter(
          (n) => chosen[n] === 'enabled' || chosen[n] === 'source',
        )
        return {
          source,
          mode: typeof theme.name === 'string' ? theme.name : null,
          tokens: sets.filter((s) => names.includes(s.name)).flatMap((s) => s.tokens),
        }
      })
    }
    const named = sets.filter((s) => /^(light|dark)$/i.test(s.name))
    const shared = sets.filter((s) => !named.includes(s)).flatMap((s) => s.tokens)
    if (named.length > 0) {
      return [
        ...named.map((s) => ({ source, mode: s.name, tokens: s.tokens })),
        { source, mode: null, tokens: shared },
      ]
    }
    return [{ source, mode: null, tokens: sets.flatMap((s) => s.tokens) }]
  }

  const tokens: RawToken[] = []
  walk(tree, [], undefined, undefined, tokens)
  const mode = typeof figmaMode === 'string' ? figmaMode : null
  return [{ source, mode, tokens }]
}

// ---------- values ----------

const toRgb = converter('rgb')

function numbers(v: unknown): number[] | null {
  return Array.isArray(v) && v.every((n) => typeof n === 'number')
    ? (v as number[])
    : null
}

/** A W3C color object ({colorSpace, components, hex}) to "#RRGGBB". */
function objectToHex(value: Json): string | null {
  if (typeof value.hex === 'string') return toHex(value.hex)
  const c = numbers(value.components)
  if (!c || c.length < 3) return null
  const [a, b, d] = c
  const space = String(value.colorSpace ?? 'srgb').toLowerCase()
  const colors: Record<string, object> = {
    srgb: { mode: 'rgb', r: a, g: b, b: d },
    'srgb-linear': { mode: 'lrgb', r: a, g: b, b: d },
    'display-p3': { mode: 'p3', r: a, g: b, b: d },
    hsl: { mode: 'hsl', h: a, s: b / 100, l: d / 100 },
    hwb: { mode: 'hwb', h: a, w: b / 100, b: d / 100 },
    lab: { mode: 'lab', l: a, a: b, b: d },
    lch: { mode: 'lch', l: a, c: b, h: d },
    oklab: { mode: 'oklab', l: a, a: b, b: d },
    oklch: { mode: 'oklch', l: a, c: b, h: d },
  }
  const color = colors[space]
  if (!color) return null
  const rgb = toRgb(color as Parameters<typeof toRgb>[0])
  const hex = rgb ? formatHex(rgb) : undefined
  return hex ? toHex(hex) : null
}

function normalizePath(text: string): string {
  return text.trim().replace(/[/]/g, '.')
}

interface Pool {
  byPath: Map<string, { token: RawToken; file: TokenFile }[]>
}

function buildPool(files: TokenFile[]): Pool {
  const byPath = new Map<string, { token: RawToken; file: TokenFile }[]>()
  for (const file of files) {
    for (const token of file.tokens) {
      const key = token.path.join('.')
      byPath.set(key, [...(byPath.get(key) ?? []), { token, file }])
    }
  }
  return { byPath }
}

function resolveValue(
  value: unknown,
  file: TokenFile,
  pool: Pool,
  depth = 0,
): string | null {
  if (depth > 20) return null // a reference loop
  if (typeof value === 'string') {
    const ref = /^\{([^{}]+)\}$/.exec(value.trim())
    if (ref) {
      const options = pool.byPath.get(normalizePath(ref[1]))
      if (!options) return null
      const target =
        options.find((o) => o.file === file) ??
        options.find((o) => o.file.mode === file.mode) ??
        options.find((o) => o.file.mode === null) ??
        options[0]
      return resolveValue(target.token.value, target.file, pool, depth + 1)
    }
    return toHex(value)
  }
  if (isObject(value)) return objectToHex(value)
  return null
}

function isColorToken(token: RawToken): boolean {
  if (token.type) return token.type.toLowerCase() === 'color'
  return typeof token.value === 'string' && toHex(token.value) !== null
}

/** All colors in a set of token files, with references followed. */
export function colorsFromTokenFiles(files: TokenFile[]): {
  colors: ImportedColor[]
  unresolved: number
} {
  const pool = buildPool(files)
  const colors: ImportedColor[] = []
  let unresolved = 0
  for (const file of files) {
    const mode = file.mode && !GENERIC_MODE.test(file.mode) ? file.mode : null
    for (const token of file.tokens) {
      if (!isColorToken(token)) continue
      const hex = resolveValue(token.value, file, pool)
      if (!hex) {
        unresolved++
        continue
      }
      colors.push({ hex, path: token.path, mode, source: file.source })
    }
  }
  return { colors, unresolved }
}
