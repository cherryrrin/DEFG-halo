import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { ROOT } from './tokens/load.ts'
import { THEME_BRAND, THEME_OUTPUT, buildTheme } from './theme/load.ts'

// Usage: npm run import-theme
// Reads /tokens/figma/defg and writes /src/theme/tokens.generated.css, the CSS custom
// properties that style Halo's own interface.

try {
  const css = buildTheme()
  const out = join(ROOT, THEME_OUTPUT)
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, css)
  const count = (css.match(/^\s+--[a-z0-9-]+:/gm) ?? []).length
  console.log(
    `Read tokens/figma/${THEME_BRAND}, wrote ${THEME_OUTPUT} (${count} declarations).`,
  )
} catch (error) {
  console.error(
    `\nImport failed: ${error instanceof Error ? error.message : String(error)}`,
  )
  process.exitCode = 1
}
