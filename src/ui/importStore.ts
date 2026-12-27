import { create } from 'zustand'
import {
  colorsForMode,
  IMAGE_PATTERN,
  modesOf,
  readColorFiles,
  readPastedColors,
  uniqueHexes,
  type ColorImport,
  type InputFile,
} from '../engine/import'
import { importImage } from '../engine/import/image'
import { backgroundIsDark } from '../engine/background'
import { bestColors } from '../engine/import/roles'
import { MAX_STOPS } from '../engine/color'
import { useHaloStore } from './store'

// What was imported from the last files or pasted list. Dropping files fills the palette
// straight away with the best 3 to 5 colors; the rest wait under "More colors from this file".
// This holds hex colors only: the source files are read, turned into colors and dropped,
// never stored or uploaded.

const EMPTY: ColorImport = { kinds: [], colors: [], warnings: [] }

interface ImportState {
  imported: ColorImport
  mode: string | null
  groupBy: 'scale' | 'name'
  /** What the last import did, in plain words. */
  message: string | null
  busy: boolean
  /** The palette before and after the last automatic fill, while Undo still applies. */
  undo: { before: string[]; after: string[] } | null
  addFiles: (files: File[]) => Promise<void>
  addPasted: (text: string) => void
  setMode: (mode: string) => void
  setGroupBy: (by: 'scale' | 'name') => void
  /** Add one of "More colors" to the palette (if there is room). */
  addToPalette: (hex: string) => void
  undoFill: () => void
  setMessage: (message: string | null) => void
}

export const useImportStore = create<ImportState>((set, get) => {
  /** Fill the palette from a fresh import, and remember how to take it back. */
  const fill = (found: ColorImport, source: string) => {
    const modes = modesOf(found)
    const mode = modes[0] ?? null
    const hexes = uniqueHexes(colorsForMode(found, mode))
    const halo = useHaloStore.getState()
    const colors = bestColors(
      hexes,
      backgroundIsDark(halo.recipe.background) ? 'dark' : 'light',
    )
    if (hexes.length === 0) {
      set({
        imported: EMPTY,
        mode: null,
        undo: null,
        message: found.warnings[0] ?? 'No colors found.',
      })
      return
    }
    if (colors.length < 2) {
      set({
        imported: found,
        mode,
        undo: null,
        message: 'I need at least two different colors to make a palette.',
      })
      return
    }
    const before = halo.recipe.palette.stops
    halo.applyStops(colors, 'Imported')
    halo.setNotice(null)
    set({
      imported: found,
      mode,
      undo: { before, after: useHaloStore.getState().recipe.palette.stops },
      message: `Filled the palette with ${colors.length} colors from ${source}.${found.warnings.length ? ` ${found.warnings[0]}` : ''}`,
    })
  }

  return {
    imported: EMPTY,
    mode: null,
    groupBy: 'scale',
    message: null,
    busy: false,
    undo: null,

    addFiles: async (files) => {
      if (files.length === 0) return
      const source = files.length === 1 ? files[0].name : `${files.length} files`
      set({ busy: true, message: `Reading ${source}…` })
      try {
        const inputs: InputFile[] = await Promise.all(
          files.map(async (f) =>
            IMAGE_PATTERN.test(f.name)
              ? { name: f.name, bytes: new Uint8Array(0) }
              : { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) },
          ),
        )
        const pictures = files.filter((f) => IMAGE_PATTERN.test(f.name))
        const others = inputs.filter((i) => !IMAGE_PATTERN.test(i.name))
        const { result, images } = await readColorFiles(others)
        const found: ColorImport = { ...result, kinds: [...result.kinds] }
        const decode = async (blob: Blob, name: string) => {
          try {
            const colors = await importImage(blob, name)
            found.colors.push(...colors)
            if (!found.kinds.includes('image')) found.kinds.push('image')
          } catch (error) {
            found.warnings.push(
              error instanceof Error ? error.message : `${name} could not be read.`,
            )
          }
        }
        for (const f of pictures) await decode(f, f.name)
        for (const img of images)
          await decode(new Blob([img.bytes as BlobPart]), img.name)
        fill(found, source)
      } catch (error) {
        set({
          message:
            error instanceof Error ? error.message : 'That file could not be read.',
        })
      } finally {
        set({ busy: false })
      }
    },

    addPasted: (text) => {
      const found = readPastedColors(text)
      if (found.colors.length === 0) {
        set({ message: found.warnings[0] ?? 'Type or paste some HEX colors first.' })
        return
      }
      fill(found, 'your list')
    },

    setMode: (mode) => {
      set({ mode })
      const { imported } = get()
      const hexes = uniqueHexes(colorsForMode(imported, mode))
      const halo = useHaloStore.getState()
      const colors = bestColors(
        hexes,
        backgroundIsDark(halo.recipe.background) ? 'dark' : 'light',
      )
      if (colors.length >= 2) {
        const before = halo.recipe.palette.stops
        halo.applyStops(colors, 'Imported')
        set({
          undo: { before, after: useHaloStore.getState().recipe.palette.stops },
          message: `Filled the palette with ${colors.length} colors (${mode}).`,
        })
      }
    },
    setGroupBy: (groupBy) => set({ groupBy }),

    addToPalette: (hex) => {
      const halo = useHaloStore.getState()
      if (halo.recipe.palette.stops.length >= MAX_STOPS) {
        set({ message: `The palette holds ${MAX_STOPS} colors. Remove one first.` })
        return
      }
      const before = halo.recipe.palette.stops
      halo.applyStops([...before, hex], 'Imported')
      set({
        undo: { before, after: useHaloStore.getState().recipe.palette.stops },
        message: `Added ${hex} to the palette.`,
      })
    },

    undoFill: () => {
      const { undo } = get()
      if (!undo) return
      const halo = useHaloStore.getState()
      // Only while the palette is still what the fill made it.
      if (halo.recipe.palette.stops.join() === undo.after.join()) {
        halo.applyStops(undo.before, 'Palette')
        set({ message: 'Put the old colors back.' })
      }
      set({ undo: null })
    },
    setMessage: (message) => set({ message }),
  }
})
