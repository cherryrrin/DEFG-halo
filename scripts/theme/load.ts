import { join } from 'node:path'
import { ROOT, readCollection } from '../tokens/load.ts'
import { buildThemeCss } from './build.ts'
import type { ThemeSources } from './build.ts'
import type { RawTree } from '../tokens/convert.ts'

/** Halo's own interface is always themed with this brand's design system. */
export const THEME_BRAND = 'defg'

export const THEME_OUTPUT = join('src', 'theme', 'tokens.generated.css')

function mode(trees: Record<string, RawTree>, name: string, collection: string): RawTree {
  const tree = trees[name]
  if (!tree) {
    throw new Error(
      `${collection} has no "${name}" mode (found: ${Object.keys(trees).join(', ')}).`,
    )
  }
  return tree
}

function onlyMode(trees: Record<string, RawTree>, collection: string): RawTree {
  const modes = Object.keys(trees)
  if (modes.length !== 1) {
    throw new Error(`${collection} has ${modes.length} modes; I expected exactly one.`)
  }
  return trees[modes[0]]
}

export function buildTheme(root: string = ROOT): string {
  const dir = join(root, 'tokens', 'figma', THEME_BRAND)
  const mapped = readCollection(join(dir, 'Mapped.zip'))
  const responsive = readCollection(join(dir, 'Responsive.zip'))
  const sources: ThemeSources = {
    brand: onlyMode(readCollection(join(dir, 'Brand.zip')), 'Brand'),
    alias: onlyMode(readCollection(join(dir, 'Alias.zip')), 'Alias'),
    mapped: {
      light: mode(mapped, 'light', 'Mapped'),
      dark: mode(mapped, 'dark', 'Mapped'),
    },
    responsive: {
      desktop: mode(responsive, 'desktop', 'Responsive'),
      mobile: mode(responsive, 'mobile', 'Responsive'),
    },
  }
  return buildThemeCss(THEME_BRAND, sources)
}
