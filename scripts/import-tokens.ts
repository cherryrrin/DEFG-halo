import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT, buildBrand, checkBrandId } from './tokens/load.ts'
import type { BrandFile } from '../src/brands/types.ts'

// Usage: npm run import-tokens -- <brand>
// Reads /tokens/<brand>/ and writes /src/brands/<brand>.json.

function summarize(brand: BrandFile): string {
  const lines: string[] = []
  lines.push(`${brand.name} (${brand.fullName})`)
  lines.push('')
  lines.push('Color scales:')
  for (const [id, scale] of Object.entries(brand.scales)) {
    const steps = Object.keys(scale.steps)
    const label = scale.label
      ? `${scale.label}${scale.alsoLabeledAs.length ? ` (also ${scale.alsoLabeledAs.join(', ')})` : ''}`
      : 'no purpose label'
    lines.push(
      `  ${id.padEnd(7)} ${steps[0]}-${steps[steps.length - 1]} (${steps.length} steps)  ${label}`,
    )
  }
  lines.push(
    `Foundation: ${Object.entries(brand.foundation)
      .map(([name, color]) => `${name} ${color.hex}`)
      .join(', ')}`,
  )
  lines.push('')
  lines.push(
    `Base (Surface/page): light ${brand.background.light.hex}, dark ${brand.background.dark.hex}`,
  )
  for (const mode of ['light', 'dark'] as const) {
    lines.push(
      `Text on ${mode}: heading ${brand.text[mode].heading.hex}, body ${brand.text[mode].body.hex}`,
    )
  }
  lines.push('')
  const { fontFamilies, fontWeights, headings, paragraphs } = brand.typography
  lines.push(`Fonts: ${Object.values(fontFamilies).join(', ')}`)
  lines.push(`Weights: ${Object.values(fontWeights).join(', ')}`)
  lines.push(
    `Desktop headings: ${Object.entries(headings)
      .map(([name, size]) => `${name} ${size.fontSize}/${size.lineHeight}`)
      .join(', ')}`,
  )
  lines.push(
    `Desktop paragraphs: ${Object.entries(paragraphs)
      .map(([name, size]) => `${name} ${size.fontSize}/${size.lineHeight}`)
      .join(', ')}`,
  )
  lines.push('')
  lines.push('Palettes (base / accent / highlight):')
  for (const palette of brand.palettes) {
    lines.push(
      `  ${palette.name.padEnd(10)} ${palette.base.token} ${palette.base.hex} / ${palette.accent.token} ${palette.accent.hex} / ${palette.highlight.token} ${palette.highlight.hex}`,
    )
  }
  return lines.join('\n')
}

try {
  const brandId = checkBrandId(process.argv[2])
  const brand = buildBrand(brandId)
  const outDir = join(ROOT, 'src', 'brands')
  mkdirSync(outDir, { recursive: true })
  const outPath = join(outDir, `${brandId}.json`)
  writeFileSync(outPath, JSON.stringify(brand, null, 2) + '\n')
  console.log(summarize(brand))
  console.log(`\nWrote src/brands/${brandId}.json`)
} catch (error) {
  console.error(
    `\nImport failed: ${error instanceof Error ? error.message : String(error)}`,
  )
  process.exitCode = 1
}
