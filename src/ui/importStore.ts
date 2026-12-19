import { create } from 'zustand'
import {
  colorsForMode,
  IMAGE_PATTERN,
  mergeImports,
  modesOf,
  readColorFiles,
  readPastedColors,
  uniqueHexes,
  type ColorImport,
  type InputFile,
} from '../engine/import'
import { importImage } from '../engine/import/image'

// What was imported and which colors are switched on. This holds hex colors only: the
// source files are read, turned into colors and dropped, never stored or uploaded.

const EMPTY: ColorImport = { kinds: [], colors: [], warnings: [] }
/** Imports with this many colors or fewer start with everything switched on. */
const SELECT_ALL_UP_TO = 12

interface ImportState {
  imported: ColorImport
  mode: string | null
  groupBy: 'scale' | 'name'
  /** The switched-on colors, in the order you want them. */
  selected: string[]
  message: string | null
  busy: boolean
  addFiles: (files: File[]) => Promise<void>
  addPasted: (text: string) => void
  setMode: (mode: string) => void
  setGroupBy: (by: 'scale' | 'name') => void
  toggle: (hex: string) => void
  move: (hex: string, delta: -1 | 1) => void
  selectAll: () => void
  clear: () => void
  setMessage: (message: string | null) => void
}

function startSelection(imp: ColorImport, mode: string | null): string[] {
  const hexes = uniqueHexes(colorsForMode(imp, mode))
  return hexes.length <= SELECT_ALL_UP_TO ? hexes : []
}

export const useImportStore = create<ImportState>((set, get) => {
  /** Add an import to the current one and refresh what is selected. */
  const absorb = (incoming: ColorImport, message?: string) => {
    const merged = mergeImports(get().imported, incoming)
    const modes = modesOf(merged)
    const mode = modes.includes(get().mode ?? '') ? get().mode : (modes[0] ?? null)
    const colors = uniqueHexes(colorsForMode(merged, mode)).length
    set({
      imported: merged,
      mode,
      selected: startSelection(merged, mode),
      message:
        message ??
        (colors === 0
          ? (merged.warnings[0] ?? 'No colors found.')
          : `Found ${colors} colors${merged.warnings.length ? `. ${merged.warnings[0]}` : '.'}`),
    })
  }

  return {
    imported: EMPTY,
    mode: null,
    groupBy: 'scale',
    selected: [],
    message: null,
    busy: false,

    addFiles: async (files) => {
      if (files.length === 0) return
      set({
        busy: true,
        message: `Reading ${files.length === 1 ? files[0].name : `${files.length} files`}…`,
      })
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
        absorb(found)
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
      absorb(found)
    },

    setMode: (mode) => set({ mode, selected: startSelection(get().imported, mode) }),
    setGroupBy: (groupBy) => set({ groupBy }),
    toggle: (hex) =>
      set({
        selected: get().selected.includes(hex)
          ? get().selected.filter((h) => h !== hex)
          : [...get().selected, hex],
      }),
    move: (hex, delta) => {
      const list = [...get().selected]
      const from = list.indexOf(hex)
      const to = from + delta
      if (from < 0 || to < 0 || to >= list.length) return
      ;[list[from], list[to]] = [list[to], list[from]]
      set({ selected: list })
    },
    selectAll: () =>
      set({ selected: uniqueHexes(colorsForMode(get().imported, get().mode)) }),
    clear: () => set({ imported: EMPTY, mode: null, selected: [], message: null }),
    setMessage: (message) => set({ message }),
  }
})
