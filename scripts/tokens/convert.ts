import { converter } from 'culori'
import type {
  BrandFile,
  Color,
  HeadingStyle,
  Mode,
  Oklch,
  Palette,
  Scale,
  TextSize,
  TokenColor,
} from '../../src/brands/types.ts'

// Turns the four Figma collections (already parsed from JSON) plus the hand-edited
// mapping file into one brand file. Pure: no file access, so it is easy to test.

/** One Figma token tree, as exported (nested groups; leaves have a "$value"). */
export type RawTree = Record<string, unknown>

export interface TokenSources {
  /** Brand collection: the raw palette, fonts and number scale. */
  brand: RawTree
  /** Alias collection: names the scales by purpose. */
  alias: RawTree
  /** Mapped collection, one tree per mode. */
  mapped: Record<Mode, RawTree>
  /** Responsive collection, Desktop mode only. */
  responsiveDesktop: RawTree
}

export interface MappingConfig {
  name: string
  fullName: string
  /** Which font each heading level uses. Figma doesn't say, so you choose here. */
  typography: {
    headings: Record<string, { fontFamily: string; fontWeight: string }>
  }
  palettes: {
    id: string
    name: string
    base: string
    accent: string
    highlight: string
  }[]
}

interface RawToken {
  $type?: string
  $value: unknown
  $extensions?: Record<string, unknown>
}

const toOklch = converter('oklch')

// ---------- small readers ----------

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isToken(value: unknown): value is RawToken {
  return isObject(value) && '$value' in value
}

function groupEntries(tree: unknown): [string, unknown][] {
  if (!isObject(tree)) return []
  return Object.entries(tree).filter(([key]) => !key.startsWith('$'))
}

function findToken(tree: unknown, path: string): RawToken | undefined {
  let node: unknown = tree
  for (const part of path.split('/')) {
    if (!isObject(node)) return undefined
    node = node[part]
  }
  return isToken(node) ? node : undefined
}

function requireToken(tree: unknown, path: string, where: string): RawToken {
  const token = findToken(tree, path)
  if (!token) throw new Error(`${where}: could not find the token "${path}".`)
  return token
}

function aliasTarget(token: RawToken): string | undefined {
  const data = token.$extensions?.['com.figma.aliasData']
  if (isObject(data) && typeof data.targetVariableName === 'string') {
    return data.targetVariableName
  }
  return undefined
}

function hexOf(token: RawToken, path: string, where: string): string {
  const value = token.$value
  if (
    isObject(value) &&
    typeof value.hex === 'string' &&
    /^#[0-9a-f]{6}$/i.test(value.hex)
  ) {
    return value.hex.toUpperCase()
  }
  throw new Error(`${where}: "${path}" is not a plain color with a hex value.`)
}

function numberOf(tree: unknown, path: string, where: string): number {
  const token = requireToken(tree, path, where)
  if (typeof token.$value !== 'number')
    throw new Error(`${where}: "${path}" is not a number.`)
  return token.$value
}

// ---------- colors ----------

function round(value: number, places: number): number {
  const factor = 10 ** places
  return Math.round(value * factor) / factor
}

export function makeColor(hex: string): Color {
  const lch = toOklch(hex)
  if (!lch) throw new Error(`"${hex}" is not a color I can read.`)
  const oklch: Oklch = {
    l: round(lch.l, 4),
    c: round(lch.c, 4),
    // True greys (white, black) have no hue; keep that honest instead of inventing 0.
    h: lch.h === undefined || Number.isNaN(lch.h) ? null : round(lch.h, 2),
  }
  return { hex, oklch }
}

function readColor(tree: unknown, path: string, where: string): Color {
  return makeColor(hexOf(requireToken(tree, path, where), path, where))
}

// ---------- Brand collection ----------

function readScales(brand: RawTree): {
  scales: Record<string, Record<string, Color>>
  foundation: Record<string, Color>
} {
  const scales: Record<string, Record<string, Color>> = {}
  const foundation: Record<string, Color> = {}

  for (const [group, node] of groupEntries(brand)) {
    const kids = groupEntries(node)
    const allColors =
      kids.length > 0 && kids.every(([, kid]) => isToken(kid) && kid.$type === 'color')
    if (!allColors) continue // fonts, number scale: read elsewhere or ignored on purpose

    if (group === 'foundation') {
      for (const [name] of kids)
        foundation[name] = readColor(node, name, `Brand/${group}`)
    } else if (kids.every(([key]) => /^\d+$/.test(key))) {
      const steps: Record<string, Color> = {}
      const ordered = [...kids].sort((a, b) => Number(a[0]) - Number(b[0]))
      for (const [step] of ordered) steps[step] = readColor(node, step, `Brand/${group}`)
      scales[group] = steps
    } else {
      throw new Error(
        `Brand: the color group "${group}" has steps that aren't numbers, so I don't know how to read it.`,
      )
    }
  }

  if (Object.keys(scales).length === 0) throw new Error('Brand: no color scales found.')
  return { scales, foundation }
}

function readStrings(brand: RawTree, group: string): Record<string, string> {
  const result: Record<string, string> = {}
  for (const [name, token] of groupEntries(brand[group])) {
    if (!isToken(token) || typeof token.$value !== 'string') {
      throw new Error(`Brand: "${group}/${name}" is not text.`)
    }
    result[name] = token.$value
  }
  if (Object.keys(result).length === 0)
    throw new Error(`Brand: nothing found under "${group}".`)
  return result
}

// ---------- Alias collection ----------

/**
 * Work out each scale's purpose label. A scale can have several Alias names
 * (red is both Primary and Error). The name that covers the most steps wins;
 * a tie goes to whichever comes first in the file. The rest become alsoLabeledAs.
 */
function readLabels(
  alias: RawTree,
  scaleIds: string[],
): Record<string, { label: string; alsoLabeledAs: string[] }> {
  // For each Alias group, count how many of its tokens point at each scale.
  const candidates: Record<string, { name: string; steps: number }[]> = {}

  for (const [groupName, group] of groupEntries(alias)) {
    const counts: Record<string, number> = {}
    for (const [tokenName, token] of groupEntries(group)) {
      // Only colors name scales. Border widths and radii (numbers) are ignored on purpose.
      if (!isToken(token) || token.$type !== 'color') continue
      const target = aliasTarget(token)
      if (!target) continue
      const scale = target.split('/')[0]
      if (scale === 'foundation') continue
      if (!scaleIds.includes(scale)) {
        throw new Error(
          `Alias: "${groupName}/${tokenName}" points at "${target}", but the Brand collection has no "${scale}" scale.`,
        )
      }
      counts[scale] = (counts[scale] ?? 0) + 1
    }
    // A group belongs to the one scale most of its tokens point at (Neutral = grey).
    const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]
    if (best) (candidates[best[0]] ??= []).push({ name: groupName, steps: best[1] })
  }

  const result: Record<string, { label: string; alsoLabeledAs: string[] }> = {}
  for (const [scale, list] of Object.entries(candidates)) {
    // Array.sort is stable, so ties keep file order.
    const sorted = [...list].sort((a, b) => b.steps - a.steps)
    result[scale] = {
      label: sorted[0].name,
      alsoLabeledAs: sorted.slice(1).map((entry) => entry.name),
    }
  }
  return result
}

// ---------- Mapped collection ----------

function readMapped(
  tree: RawTree,
  mode: Mode,
  path: string,
): TokenColor & { via: string } {
  const where = `Mapped/${mode}`
  const token = requireToken(tree, path, where)
  const via = aliasTarget(token)
  if (!via) throw new Error(`${where}: "${path}" is not linked to an Alias color.`)
  return { token: path, ...makeColor(hexOf(token, path, where)), via }
}

// ---------- Responsive collection ----------

function readTextSize(tree: unknown, where: string): TextSize {
  return {
    fontSize: numberOf(tree, 'font size', where),
    lineHeight: numberOf(tree, 'line height', where),
  }
}

function readSizes(responsive: RawTree): {
  headings: Record<string, TextSize>
  paragraphs: Record<string, TextSize>
} {
  const headings: Record<string, TextSize> = {}
  const paragraphs: Record<string, TextSize> = {}
  for (const [group, node] of groupEntries(responsive)) {
    const where = `Responsive/Desktop/${group}`
    if (/^h[1-6]$/.test(group)) headings[group] = readTextSize(node, where)
    const paragraph = /^paragraph (\w+)$/.exec(group)
    if (paragraph) paragraphs[paragraph[1]] = readTextSize(node, where)
  }
  for (const level of ['h1', 'h2', 'h3', 'h4', 'h5', 'h6']) {
    if (!headings[level])
      throw new Error(`Responsive/Desktop: no "${level}" sizes found.`)
  }
  if (Object.keys(paragraphs).length === 0) {
    throw new Error('Responsive/Desktop: no paragraph sizes found.')
  }
  return { headings, paragraphs }
}

/** Add the font and weight you chose in mapping.json to each heading's Figma sizes. */
function styleHeadings(
  sizes: Record<string, TextSize>,
  choices: MappingConfig['typography']['headings'] | undefined,
  fontFamilies: Record<string, string>,
  fontWeights: Record<string, string>,
): Record<string, HeadingStyle> {
  const result: Record<string, HeadingStyle> = {}
  for (const [level, size] of Object.entries(sizes)) {
    const choice = choices?.[level]
    if (!choice) {
      throw new Error(
        `mapping.json: typography.headings has no entry for "${level}". Give it a fontFamily and fontWeight.`,
      )
    }
    const family = fontFamilies[choice.fontFamily]
    if (!family) {
      throw new Error(
        `mapping.json: ${level} uses the font "${choice.fontFamily}", which isn't in Brand. Available: ${Object.keys(fontFamilies).join(', ')}.`,
      )
    }
    if (!(choice.fontWeight in fontWeights)) {
      throw new Error(
        `mapping.json: ${level} uses the weight "${choice.fontWeight}", which isn't in Brand. Available: ${Object.keys(fontWeights).join(', ')}.`,
      )
    }
    result[level] = {
      fontFamily: family,
      fontFamilyToken: choice.fontFamily,
      fontWeight: fontWeights[choice.fontWeight],
      ...size,
    }
  }
  return result
}

// ---------- palettes (your mapping file) ----------

function resolvePaletteColor(
  palette: string,
  role: string,
  token: string,
  scales: Record<string, Scale>,
  foundation: Record<string, Color>,
): TokenColor {
  const [group, name] = token.split('/')
  const color = group === 'foundation' ? foundation[name] : scales[group]?.steps[name]
  if (!color) {
    const known = Object.entries(scales)
      .map(([id, scale]) => `${id} (${Object.keys(scale.steps).join(', ')})`)
      .join('; ')
    throw new Error(
      `mapping.json: palette "${palette}" ${role} is "${token}", which doesn't exist. ` +
        `Use scale/step, e.g. "red/500", or "foundation/white". Available: ${known}.`,
    )
  }
  return { token, ...color }
}

function buildPalettes(
  config: MappingConfig,
  scales: Record<string, Scale>,
  foundation: Record<string, Color>,
): Palette[] {
  const seen = new Set<string>()
  return config.palettes.map((entry) => {
    if (seen.has(entry.id))
      throw new Error(`mapping.json: two palettes share the id "${entry.id}".`)
    seen.add(entry.id)
    const pick = (role: 'base' | 'accent' | 'highlight') =>
      resolvePaletteColor(entry.name, role, entry[role], scales, foundation)
    return {
      id: entry.id,
      name: entry.name,
      base: pick('base'),
      accent: pick('accent'),
      highlight: pick('highlight'),
    }
  })
}

// ---------- everything together ----------

export function convertTokens(
  brandId: string,
  sources: TokenSources,
  config: MappingConfig,
): BrandFile {
  const { scales: rawScales, foundation } = readScales(sources.brand)
  const labels = readLabels(sources.alias, Object.keys(rawScales))

  const scales: Record<string, Scale> = {}
  for (const [id, steps] of Object.entries(rawScales)) {
    scales[id] = {
      label: labels[id]?.label ?? null,
      alsoLabeledAs: labels[id]?.alsoLabeledAs ?? [],
      steps,
    }
  }

  const fontFamilies = readStrings(sources.brand, 'Font family')
  const fontWeights = readStrings(sources.brand, 'Font weight')
  const sizes = readSizes(sources.responsiveDesktop)

  const modes: Mode[] = ['light', 'dark']
  const background = {} as BrandFile['background']
  const text = {} as BrandFile['text']
  for (const mode of modes) {
    background[mode] = readMapped(sources.mapped[mode], mode, 'Surface/page')
    text[mode] = {
      heading: readMapped(sources.mapped[mode], mode, 'Text/headings'),
      body: readMapped(sources.mapped[mode], mode, 'Text/body'),
    }
  }

  return {
    _generated: `Generated by "npm run import-tokens" from /tokens/figma/${brandId}. Do not edit by hand.`,
    id: brandId,
    name: config.name,
    fullName: config.fullName,
    scales,
    foundation,
    background,
    text,
    typography: {
      fontFamilies,
      fontWeights,
      headings: styleHeadings(
        sizes.headings,
        config.typography?.headings,
        fontFamilies,
        fontWeights,
      ),
      paragraphs: sizes.paragraphs,
    },
    palettes: buildPalettes(config, scales, foundation),
  }
}
