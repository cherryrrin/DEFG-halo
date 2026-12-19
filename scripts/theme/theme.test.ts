import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ROOT } from '../tokens/load.ts'
import { buildThemeCss } from './build.ts'
import type { ThemeSources } from './build.ts'
import { THEME_OUTPUT, buildTheme } from './load.ts'

const css = buildTheme()

/** Pull "--name: value" pairs out of one CSS block (the one starting at `marker`). */
function declarationsAfter(marker: string): [string, string][] {
  const start = css.indexOf(marker)
  if (start === -1) throw new Error(`No block starting with ${marker}`)
  const end = css.indexOf('\n}', start)
  return [...css.slice(start, end).matchAll(/^\s+(--[a-z0-9-]+): (.+);$/gm)].map((m) => [
    m[1],
    m[2],
  ])
}

describe('the real DEFG theme', () => {
  const brand = declarationsAfter('/* Tier 1')
  const alias = declarationsAfter('/* Tier 2')
  const light = declarationsAfter("[data-theme='light']")
  const dark = declarationsAfter("[data-theme='dark']")

  it('keeps Figma names in all three tiers', () => {
    const names = (decls: [string, string][]) => decls.map(([name]) => name)
    expect(names(brand)).toContain('--brand-red-500')
    expect(names(brand)).toContain('--brand-foundation-off-white')
    expect(names(brand)).toContain('--brand-font-family-the-future-mono')
    expect(names(alias)).toContain('--alias-primary-500')
    expect(names(alias)).toContain('--alias-border-radius-md')
    expect(names(light)).toContain('--surface-page')
    expect(names(light)).toContain('--text-action-hover')
  })

  it('has every Brand color scale and the spacing scale', () => {
    const scaleColors = brand.filter(([name]) =>
      /^--brand-(grey|blue|red|orange|green|yellow|iris)-\d+$/.test(name),
    )
    expect(scaleColors).toHaveLength(65)
    expect(brand.filter(([name]) => name.startsWith('--brand-scale-'))).toHaveLength(18)
    expect(Object.fromEntries(brand)['--brand-scale-400']).toBe('16px')
  })

  it('only Brand holds real values; Alias points at Brand and Mapped points at Alias', () => {
    for (const [name, value] of alias) {
      expect(value, name).toMatch(/^var\(--brand-[a-z0-9-]+\)$/)
    }
    for (const [name, value] of [...light, ...dark]) {
      expect(value, name).toMatch(/^var\(--alias-[a-z0-9-]+\)$/)
    }
  })

  it('has 44 Mapped tokens (text, icon, surface, border) in each mode, with the same names', () => {
    expect(light).toHaveLength(44)
    expect(dark).toHaveLength(44)
    expect(dark.map(([name]) => name)).toEqual(light.map(([name]) => name))
    for (const [name] of light) expect(name).toMatch(/^--(text|icon|surface|border)-/)
  })

  it('Light and Dark differ where Figma says they do', () => {
    const l = Object.fromEntries(light)
    const d = Object.fromEntries(dark)
    expect(l['--surface-page']).toBe('var(--alias-neutral-white)')
    expect(d['--surface-page']).toBe('var(--alias-neutral-black)')
    expect(l['--text-body']).toBe('var(--alias-neutral-900)')
    expect(d['--text-body']).toBe('var(--alias-neutral-50)')
    expect(l['--surface-action']).toBe(d['--surface-action'])
  })

  it('has Alias border widths and radii', () => {
    const a = Object.fromEntries(alias)
    expect(a['--alias-border-width-md']).toBe('var(--brand-scale-50)')
    expect(a['--alias-border-radius-round']).toBe('var(--brand-scale-1600)')
  })

  it('has Desktop and Mobile type sizes', () => {
    const desktop = css.slice(css.indexOf("[data-device='desktop']"))
    expect(desktop).toMatch(/--responsive-h1-font-size: 36px;/)
    expect(desktop).toMatch(/--responsive-h1-line-height: 48px;/)
    expect(css).toMatch(/--responsive-h1-font-size: 32px;/)
    expect(css).toMatch(/--responsive-paragraph-md-font-size: 17px;/)
    expect(css).toMatch(/@media \(max-width: 639px\)/)
  })

  it('matches the committed src/theme/tokens.generated.css, so nobody edited it by hand', () => {
    expect(readFileSync(join(ROOT, THEME_OUTPUT), 'utf8')).toBe(css)
  })
})

// ---------- hand-made data, for the safety checks ----------

const color = (hex: string, target?: string, set?: string) => ({
  $type: 'color',
  $value: { hex },
  $extensions: target
    ? {
        'com.figma.aliasData': { targetVariableName: target, targetVariableSetName: set },
      }
    : {},
})
const num = (value: number) => ({ $type: 'number', $value: value })

function mini(overrides: Partial<ThemeSources> = {}): ThemeSources {
  const mapped = { Surface: { page: color('#FFFFFF', 'Neutral/white', 'Alias') } }
  return {
    brand: { foundation: { white: color('#FFFFFF') }, Scale: { '100': num(4) } },
    alias: { Neutral: { white: color('#FFFFFF', 'foundation/white') } },
    mapped: { light: mapped, dark: mapped },
    responsive: {
      desktop: { h1: { 'font size': num(36) } },
      mobile: { h1: { 'font size': num(32) } },
    },
    ...overrides,
  }
}

describe('buildThemeCss safety checks', () => {
  it('builds from a small valid export', () => {
    expect(buildThemeCss('mini', mini())).toMatch(
      /--surface-page: var\(--alias-neutral-white\)/,
    )
  })

  it('stops when a token points at something that does not exist', () => {
    const mapped = { Surface: { page: color('#FFFFFF', 'Neutral/nope', 'Alias') } }
    expect(() =>
      buildThemeCss('mini', mini({ mapped: { light: mapped, dark: mapped } })),
    ).toThrow(/--alias-neutral-nope, which doesn't exist/)
  })

  it('stops when Mapped points into the wrong collection', () => {
    const mapped = { Surface: { page: color('#FFFFFF', 'foundation/white', 'Brand') } }
    expect(() =>
      buildThemeCss('mini', mini({ mapped: { light: mapped, dark: mapped } })),
    ).toThrow(/points into "Brand", but I expected Alias/)
  })

  it('stops when Light and Dark do not have the same tokens', () => {
    const dark = { Surface: { other: color('#000000', 'Neutral/white', 'Alias') } }
    const sources = mini()
    expect(() =>
      buildThemeCss('mini', {
        ...sources,
        mapped: { light: sources.mapped.light, dark },
      }),
    ).toThrow(/different tokens in Light and Dark/)
  })

  it('stops when Desktop and Mobile do not have the same tokens', () => {
    expect(() =>
      buildThemeCss(
        'mini',
        mini({ responsive: { desktop: { h1: { 'font size': num(36) } }, mobile: {} } }),
      ),
    ).toThrow(/different tokens in Desktop and Mobile/)
  })
})
