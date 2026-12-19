import type { RawTree } from '../tokens/convert.ts'

// Turns the DEFG Figma collections into one CSS file of custom properties, keeping the
// three tiers:  Brand  <-  Alias  <-  Mapped.   Each tier points at the one below it with
// var(), so switching Light/Dark only has to swap the Mapped tier.
//
// This styles Halo's own interface. It has nothing to do with gradient colors, which
// come from /src/brands.

export interface ThemeSources {
  brand: RawTree
  alias: RawTree
  mapped: { light: RawTree; dark: RawTree }
  responsive: { desktop: RawTree; mobile: RawTree }
}

interface Entry {
  path: string[]
  type: string
  value: unknown
  /** Figma name of the token this one points at, e.g. "red/500". */
  alias?: string
  /** Figma collection of the target, when the export says (Mapped does). */
  aliasSet?: string
}

type Decl = [name: string, value: string]

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function collect(tree: unknown, path: string[] = []): Entry[] {
  if (!isObject(tree)) return []
  if ('$value' in tree) {
    const ext = isObject(tree.$extensions) ? tree.$extensions : {}
    const alias = isObject(ext['com.figma.aliasData'])
      ? ext['com.figma.aliasData']
      : undefined
    return [
      {
        path,
        type: String(tree.$type),
        value: tree.$value,
        alias:
          typeof alias?.targetVariableName === 'string'
            ? alias.targetVariableName
            : undefined,
        aliasSet:
          typeof alias?.targetVariableSetName === 'string'
            ? alias.targetVariableSetName
            : undefined,
      },
    ]
  }
  return Object.entries(tree)
    .filter(([key]) => !key.startsWith('$'))
    .flatMap(([key, child]) => collect(child, [...path, key]))
}

/** "Font family/theFutureMono" -> "font-family-the-future-mono". */
function slug(part: string): string {
  return part
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[\s/_]+/g, '-')
    .toLowerCase()
}

const customProperty = (tier: string | null, path: string[]) =>
  `--${[...(tier ? [tier] : []), ...path.map(slug)].join('-')}`

function literal(entry: Entry): string {
  const where = entry.path.join('/')
  if (entry.type === 'color') {
    const hex = isObject(entry.value) ? entry.value.hex : undefined
    if (typeof hex !== 'string')
      throw new Error(`"${where}" is a color without a hex value.`)
    return hex.toUpperCase()
  }
  if (entry.type === 'number' && typeof entry.value === 'number')
    return `${entry.value}px`
  if (entry.type === 'string' && typeof entry.value === 'string') {
    return JSON.stringify(entry.value)
  }
  throw new Error(`"${where}" has a kind of value I don't know how to write as CSS.`)
}

function tierDecls(
  entries: Entry[],
  tier: string | null,
  pointsAt: { tier: string; collection: string } | null,
): Decl[] {
  return entries.map((entry) => {
    const name = customProperty(tier, entry.path)
    if (!pointsAt) return [name, literal(entry)]
    if (!entry.alias) {
      throw new Error(
        `${entry.path.join('/')} should point at a ${pointsAt.collection} token.`,
      )
    }
    if (
      entry.aliasSet &&
      entry.aliasSet.toLowerCase() !== pointsAt.collection.toLowerCase()
    ) {
      throw new Error(
        `${entry.path.join('/')} points into "${entry.aliasSet}", but I expected ${pointsAt.collection}.`,
      )
    }
    return [name, `var(${customProperty(pointsAt.tier, entry.alias.split('/'))})`]
  })
}

function block(selector: string, decls: Decl[], indent = ''): string {
  const lines = decls.map(([name, value]) => `${indent}  ${name}: ${value};`)
  return `${indent}${selector} {\n${lines.join('\n')}\n${indent}}`
}

function checkNoDuplicates(decls: Decl[], where: string) {
  const seen = new Set<string>()
  for (const [name] of decls) {
    if (seen.has(name))
      throw new Error(`${where}: two tokens would both be called ${name}.`)
    seen.add(name)
  }
}

export function buildThemeCss(brandId: string, sources: ThemeSources): string {
  const brand = tierDecls(collect(sources.brand), 'brand', null)
  const alias = tierDecls(collect(sources.alias), 'alias', {
    tier: 'brand',
    collection: 'Brand',
  })
  const mapped = {
    light: tierDecls(collect(sources.mapped.light), null, {
      tier: 'alias',
      collection: 'Alias',
    }),
    dark: tierDecls(collect(sources.mapped.dark), null, {
      tier: 'alias',
      collection: 'Alias',
    }),
  }
  const desktop = tierDecls(collect(sources.responsive.desktop), 'responsive', null)
  const mobile = tierDecls(collect(sources.responsive.mobile), 'responsive', null)

  for (const [where, decls] of Object.entries({
    Brand: brand,
    Alias: alias,
    'Mapped (Light)': mapped.light,
    'Mapped (Dark)': mapped.dark,
    'Responsive (Desktop)': desktop,
    'Responsive (Mobile)': mobile,
  })) {
    checkNoDuplicates(decls, where)
  }

  // Light and Dark must define exactly the same names, or a component could lose a color.
  const names = (decls: Decl[]) => decls.map(([name]) => name).join(',')
  if (names(mapped.light) !== names(mapped.dark)) {
    throw new Error('Mapped has different tokens in Light and Dark.')
  }
  if (names(desktop) !== names(mobile)) {
    throw new Error('Responsive has different tokens in Desktop and Mobile.')
  }

  // Every var() must point at something that exists.
  const defined = new Set([...brand, ...alias, ...mapped.light].map(([name]) => name))
  for (const [name, value] of [...alias, ...mapped.light, ...mapped.dark]) {
    const target = /^var\((--[^)]+)\)$/.exec(value)?.[1]
    if (target && !defined.has(target)) {
      throw new Error(`${name} points at ${target}, which doesn't exist in the export.`)
    }
  }

  return [
    `/* Generated by "npm run import-theme" from /tokens/figma/${brandId}. Do not edit by hand. */`,
    `/* Styles Halo's own interface only. Gradient colors come from /src/brands. */`,
    '',
    '/* Tier 1: Brand (the raw values) */',
    block(':root', brand),
    '',
    '/* Tier 2: Alias (purpose names, pointing at Brand) */',
    block(':root', alias),
    '',
    '/* Tier 3: Mapped (where each color is used, pointing at Alias). Components use this tier. */',
    block(":root,\n[data-theme='light']", mapped.light),
    '',
    block("[data-theme='dark']", mapped.dark),
    '',
    '/* Responsive type sizes. Desktop by default; Mobile on narrow screens or when forced. */',
    block(":root,\n[data-device='desktop']", desktop),
    '',
    '@media (max-width: 767px) {',
    block(":root:not([data-device='desktop'])", mobile, '  '),
    '}',
    '',
    block("[data-device='mobile']", mobile),
    '',
  ].join('\n')
}
