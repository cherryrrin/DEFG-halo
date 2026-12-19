import { toHex } from './color'
import { parseCssColors } from './css'
import { parseHexList } from './hexlist'
import { parseSvgColors } from './svg'
import { colorsFromTokenFiles, readTokenJson } from './tokens'
import { ImportError, mergeImports, type ColorImport, type ImportKind } from './types'
import { unzipInput, type InputFile } from './zip'

export * from './types'
export { parseHexList } from './hexlist'
export { toHex } from './color'
export { unzipInput } from './zip'
export type { InputFile } from './zip'

const decoder = new TextDecoder('utf-8')

export const IMAGE_PATTERN = /\.(jpe?g|png|webp)$/i

function empty(): ColorImport {
  return { kinds: [], colors: [], warnings: [] }
}

/** The display name of a file inside a zip: "Brand/Mode 1.tokens.json" -> "Brand". */
function collectionName(name: string): string {
  const parts = name.split('/')
  return parts.length > 1 ? parts[0] : name.replace(/\.[^.]+$/, '')
}

/**
 * Read everything that is not a picture: .zip, .json, .css and .svg files, all together, so
 * aliases that point from one file into another still resolve. Pictures inside zips are
 * returned in `images` for the caller to decode.
 */
export async function readColorFiles(
  inputs: InputFile[],
): Promise<{ result: ColorImport; images: InputFile[] }> {
  const flat: InputFile[] = []
  for (const input of inputs) {
    if (/\.zip$/i.test(input.name)) {
      try {
        flat.push(...(await unzipInput(input)))
      } catch (error) {
        throw new ImportError(
          error instanceof Error && /too (many|big)/.test(error.message)
            ? error.message
            : `${input.name} could not be opened as a zip.`,
        )
      }
    } else flat.push(input)
  }

  let result = empty()
  const images: InputFile[] = []
  const tokenFiles: ReturnType<typeof readTokenJson> = []
  const kinds = new Set<ImportKind>()

  for (const file of flat) {
    const lower = file.name.toLowerCase()
    if (IMAGE_PATTERN.test(lower)) {
      images.push(file)
    } else if (lower.endsWith('.json')) {
      let tree: unknown
      try {
        tree = JSON.parse(decoder.decode(file.bytes))
      } catch {
        result.warnings.push(`${file.name} is not valid JSON, so I skipped it.`)
        continue
      }
      const found = readTokenJson(tree, collectionName(file.name))
      // Figma files without a mode name take it from the file name ("Light.tokens.json").
      for (const f of found) {
        if (f.mode === null && /\.tokens\.json$/i.test(file.name)) {
          const base = file.name
            .split('/')
            .pop()!
            .replace(/\.tokens\.json$/i, '')
          f.mode = base
        }
      }
      tokenFiles.push(...found)
      kinds.add('tokens')
    } else if (lower.endsWith('.css')) {
      const colors = parseCssColors(decoder.decode(file.bytes), collectionName(file.name))
      result = mergeImports(result, { kinds: ['css'], colors, warnings: [] })
      if (colors.length === 0) {
        result.warnings.push(`${file.name} has no custom properties with colors in them.`)
      }
    } else if (lower.endsWith('.svg')) {
      const colors = parseSvgColors(decoder.decode(file.bytes), collectionName(file.name))
      result = mergeImports(result, { kinds: ['svg'], colors, warnings: [] })
      if (colors.length === 0)
        result.warnings.push(`${file.name} has no fill or stroke colors.`)
    } else if (!/\.(png|jpe?g|webp)$/i.test(lower)) {
      result.warnings.push(
        `I can't read ${file.name}. Use a picture, .zip, .json, .css or .svg.`,
      )
    }
  }

  if (tokenFiles.length > 0) {
    const { colors, unresolved } = colorsFromTokenFiles(tokenFiles)
    result = mergeImports(result, { kinds: ['tokens'], colors, warnings: [] })
    if (unresolved > 0) {
      result.warnings.push(
        `${unresolved} tokens pointed at colors I couldn't find, so I left them out.`,
      )
    }
    if (colors.length === 0)
      result.warnings.push('No color tokens were found in the token files.')
  }
  result.kinds = [...new Set([...result.kinds, ...kinds])]
  return { result, images }
}

/** Colors typed or pasted as text. */
export function readPastedColors(text: string): ColorImport {
  const { colors, skipped } = parseHexList(text)
  const warnings = skipped.length
    ? [
        `Skipped ${skipped.length} that aren't screen colors: ${skipped.slice(0, 4).join(', ')}${skipped.length > 4 ? '…' : ''}`,
      ]
    : []
  return { kinds: ['hex'], colors, warnings }
}

export { toHex as colorToHex }
