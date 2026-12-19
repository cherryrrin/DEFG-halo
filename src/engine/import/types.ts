// What colour import produces. Everything here stays in the browser: files are read with
// local APIs only and never sent anywhere.

export type ImportKind = 'image' | 'tokens' | 'css' | 'svg' | 'hex'

export interface ImportedColor {
  /** "#RRGGBB" in capitals. */
  hex: string
  /** Where the color sits, e.g. ["grey", "50"] or ["Text", "headings"]. Empty for images. */
  path: string[]
  /** The mode it belongs to ("Light", "Dark"), or null if it applies to every mode. */
  mode: string | null
  /** The file it came from. */
  source: string
  /** Share of the picture (images) or how often it is used (SVG), 0 to 1. Optional. */
  weight?: number
}

export interface ColorImport {
  kinds: ImportKind[]
  colors: ImportedColor[]
  /** Things that could not be read, worded for a person. */
  warnings: string[]
}

export class ImportError extends Error {}

/** The modes found in an import, in the order they first appear. */
export function modesOf(imp: ColorImport): string[] {
  const modes: string[] = []
  for (const color of imp.colors) {
    if (color.mode && !modes.includes(color.mode)) modes.push(color.mode)
  }
  return modes
}

/** The colors for one mode: its own plus the shared ones. Null mode = everything. */
export function colorsForMode(imp: ColorImport, mode: string | null): ImportedColor[] {
  if (mode === null) return imp.colors
  return imp.colors.filter((c) => c.mode === null || c.mode === mode)
}

export function mergeImports(a: ColorImport, b: ColorImport): ColorImport {
  return {
    kinds: [...new Set([...a.kinds, ...b.kinds])],
    colors: [...a.colors, ...b.colors],
    warnings: [...a.warnings, ...b.warnings],
  }
}

export interface ColorGroup {
  name: string
  colors: ImportedColor[]
}

/**
 * Group colors for display. "scale" groups by the token's parent (grey/50 goes under
 * "grey"); "name" groups by its first part (Text/headings goes under "Text"). Colors with
 * no path go under their source.
 */
export function groupColors(colors: ImportedColor[], by: 'scale' | 'name'): ColorGroup[] {
  const groups = new Map<string, ImportedColor[]>()
  for (const color of colors) {
    let name = color.source
    if (color.path.length > 0) {
      name =
        by === 'name' || color.path.length === 1
          ? color.path[0]
          : color.path.slice(0, -1).join('/')
    }
    groups.set(name, [...(groups.get(name) ?? []), color])
  }
  return [...groups].map(([name, list]) => ({ name, colors: list }))
}

/** One entry per distinct hex, keeping the first. */
export function uniqueHexes(colors: ImportedColor[]): string[] {
  return [...new Set(colors.map((c) => c.hex))]
}
