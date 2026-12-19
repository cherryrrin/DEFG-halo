import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'
import { convertTokens } from './convert.ts'
import type { MappingConfig, RawTree } from './convert.ts'
import type { BrandFile } from '../../src/brands/types.ts'

// Reads /tokens/figma/<brand>/*.zip (the Figma export) and mapping.json, then converts them.

export const ROOT = join(import.meta.dirname, '..', '..')

/** Every brand that has a folder in /tokens/figma, in alphabetical order. */
export function listBrands(root: string = ROOT): string[] {
  const dir = join(root, 'tokens', 'figma')
  if (!existsSync(dir)) throw new Error('There is no tokens/figma folder.')
  const brands = readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
  if (brands.length === 0) throw new Error('tokens/figma has no brand folders in it.')
  return brands
}

/** Brand ids become folder and file names, so keep them boring. */
export function checkBrandId(brandId: string | undefined): string {
  if (!brandId || !/^[a-z0-9-]+$/.test(brandId)) {
    throw new Error(
      'Tell me which brand, using lowercase letters, numbers and dashes. Example: npm run import-tokens -- defg',
    )
  }
  return brandId
}

/** Read one collection zip. Returns its token trees keyed by Figma mode name (lowercase). */
export function readCollection(zipPath: string): Record<string, RawTree> {
  if (!existsSync(zipPath)) throw new Error(`Missing ${zipPath}. Export it from Figma.`)
  const files = unzipSync(new Uint8Array(readFileSync(zipPath)))
  const trees: Record<string, RawTree> = {}
  for (const [name, bytes] of Object.entries(files)) {
    if (!name.endsWith('.tokens.json') || name.startsWith('__MACOSX')) continue
    const tree = JSON.parse(strFromU8(bytes)) as RawTree
    const extensions = tree.$extensions as Record<string, unknown> | undefined
    const mode = extensions?.['com.figma.modeName']
    const key = typeof mode === 'string' ? mode : name.replace(/\.tokens\.json$/, '')
    trees[key.toLowerCase()] = tree
  }
  if (Object.keys(trees).length === 0)
    throw new Error(`${zipPath} has no .tokens.json files.`)
  return trees
}

function onlyMode(trees: Record<string, RawTree>, collection: string): RawTree {
  const modes = Object.keys(trees)
  if (modes.length !== 1) {
    throw new Error(
      `${collection} has ${modes.length} modes (${modes.join(', ')}); I expected exactly one.`,
    )
  }
  return trees[modes[0]]
}

function needMode(
  trees: Record<string, RawTree>,
  mode: string,
  collection: string,
): RawTree {
  const tree = trees[mode]
  if (!tree) {
    throw new Error(
      `${collection} has no "${mode}" mode (found: ${Object.keys(trees).join(', ')}).`,
    )
  }
  return tree
}

export function buildBrand(brandId: string, root: string = ROOT): BrandFile {
  const dir = join(root, 'tokens', 'figma', brandId)
  if (!existsSync(dir)) throw new Error(`There is no folder at tokens/figma/${brandId}.`)

  const mappingPath = join(dir, 'mapping.json')
  if (!existsSync(mappingPath))
    throw new Error(`Missing tokens/figma/${brandId}/mapping.json.`)
  const config = JSON.parse(readFileSync(mappingPath, 'utf8')) as MappingConfig

  const mapped = readCollection(join(dir, 'Mapped.zip'))
  const responsive = readCollection(join(dir, 'Responsive.zip'))

  return convertTokens(
    brandId,
    {
      brand: onlyMode(readCollection(join(dir, 'Brand.zip')), 'Brand'),
      alias: onlyMode(readCollection(join(dir, 'Alias.zip')), 'Alias'),
      mapped: {
        light: needMode(mapped, 'light', 'Mapped'),
        dark: needMode(mapped, 'dark', 'Mapped'),
      },
      responsiveDesktop: needMode(responsive, 'desktop', 'Responsive'),
    },
    config,
  )
}
