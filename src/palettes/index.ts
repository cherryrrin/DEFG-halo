import { PaletteError, validatePalette } from '../engine/palette'
import type { Palette } from '../engine/palette'

// Saved palettes. Drop a palette file (from "Save palette") into this folder and commit it,
// and it shows up in the Palette list for everyone. A broken file stops the build with the
// file's name, so it can't sit here unnoticed.
const files = import.meta.glob<unknown>('./*.json', { eager: true, import: 'default' })

export interface FilePalette {
  /** The file name without .json. */
  id: string
  palette: Palette
}

export const filePalettes: FilePalette[] = Object.entries(files)
  .map(([path, data]) => {
    const id = path.replace(/^\.\//, '').replace(/\.json$/, '')
    try {
      return { id, palette: validatePalette(data) }
    } catch (error) {
      const why = error instanceof PaletteError ? error.message : String(error)
      throw new Error(`src/palettes/${id}.json can't be used: ${why}`, { cause: error })
    }
  })
  .sort((a, b) => a.id.localeCompare(b.id))
