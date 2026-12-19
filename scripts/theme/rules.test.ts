import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ROOT } from '../tokens/load.ts'

// Rule: components get colors from the Mapped tokens only (--text-*, --icon-*, --surface-*,
// --border-*). That is what lets Light/Dark work by switching mode. Spacing, border widths
// and radii may come from the Scale and Alias tokens, and fonts from the Brand font tokens.

function filesUnder(dir: string, extensions: string[]): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter(
      (entry) => entry.isFile() && extensions.some((ext) => entry.name.endsWith(ext)),
    )
    .map((entry) => join(entry.parentPath, entry.name))
}

const componentFiles = [
  ...filesUnder(join(ROOT, 'src', 'ui'), ['.css', '.tsx']),
  join(ROOT, 'src', 'theme', 'theme.css'),
]
const stylesheets = componentFiles.filter((file) => file.endsWith('.css'))

const ALLOWED_BRAND = /^--brand-(scale|font)-/
const ALLOWED_ALIAS = /^--alias-border-(width|radius)-/

describe('component styling rules', () => {
  it('finds the component files', () => {
    expect(stylesheets.length).toBeGreaterThanOrEqual(4)
  })

  it('has no raw colors in stylesheets', () => {
    for (const file of stylesheets) {
      const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
      const raw = css.match(
        /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\(/g,
      )
      expect(raw, `${relative(ROOT, file)} has a raw color`).toBeNull()
    }
  })

  it('never uses a Brand or Alias color directly', () => {
    for (const file of componentFiles) {
      const text = readFileSync(file, 'utf8')
      for (const [, name] of text.matchAll(/var\((--(?:brand|alias)-[a-z0-9-]+)/g)) {
        const allowed = name.startsWith('--brand-') ? ALLOWED_BRAND : ALLOWED_ALIAS
        expect(allowed.test(name), `${relative(ROOT, file)} uses ${name}`).toBe(true)
      }
    }
  })

  it('only uses tokens that exist in the generated theme', () => {
    const generated = readFileSync(
      join(ROOT, 'src', 'theme', 'tokens.generated.css'),
      'utf8',
    )
    const defined = new Set(
      [...generated.matchAll(/^\s+(--[a-z0-9-]+):/gm)].map((m) => m[1]),
    )
    // Hand-written semantic tokens from theme.css, and values Radix supplies at run time.
    const local = new Set([
      '--font-sans',
      '--font-mono',
      '--font-weight-light',
      '--font-weight-regular',
      '--font-weight-bold',
      // Layout: the bottom sheet's current height, written by Sheet.tsx so the canvas can refit.
      '--halo-sheet-h',
    ])
    for (const file of componentFiles) {
      const text = readFileSync(file, 'utf8')
      for (const [, name] of text.matchAll(/var\((--[a-z0-9-]+)/g)) {
        if (name.startsWith('--radix-')) continue
        expect(
          defined.has(name) || local.has(name),
          `${relative(ROOT, file)} uses ${name}`,
        ).toBe(true)
      }
    }
  })
})
