import { create } from 'zustand'
import { brands, defaultBrandId } from '../brands'
import { addStop, createPalette, removeStop, setStop } from '../engine/palette'
import {
  applyShapePreset,
  canvasFor,
  type CanvasPresetId,
  clampRecipe,
  createDefaultRecipe,
  type Recipe,
  type ShapePresetId,
} from '../engine/recipe'
import { seededRandom } from '../engine/seed'

const brand = brands[defaultBrandId]

/** The brand's starter palettes, as Halo palettes (stops from the shape outward). */
export const brandPalettes = brand.palettes.map((p) => ({
  id: p.id,
  palette: createPalette(p.name, [p.base.hex, p.accent.hex, p.highlight.hex]),
}))

/** The canvas base color for each mode comes from the brand file (Figma Surface/page). */
export function canvasBaseHex(recipe: Recipe): string {
  return brand.background[recipe.canvasBase === 'dark' ? 'dark' : 'light'].hex
}

interface HaloState {
  recipe: Recipe
  /** Loop position (0 to 1) to hold the picture at. Null = follow the clock. For tests. */
  phase: number | null
  setPhase: (phase: number | null) => void
  setCanvasPreset: (id: CanvasPresetId) => void
  /** Which brand palette is selected, or 'custom' once a color was edited. */
  paletteId: string
  /** Replace the recipe with a changed copy; numbers are kept in range. */
  update: (change: (recipe: Recipe) => Recipe) => void
  applyPreset: (id: ShapePresetId) => void
  choosePalette: (id: string) => void
  editStop: (index: number, hex: string) => void
  addPaletteStop: () => void
  removePaletteStop: (index: number) => void
  newSeed: () => void
}

export const useHaloStore = create<HaloState>((set, get) => ({
  recipe: createDefaultRecipe(brandPalettes[0].palette),
  paletteId: brandPalettes[0].id,
  phase: null,
  setPhase: (phase) => set({ phase }),
  setCanvasPreset: (id) => get().update((r) => ({ ...r, canvas: canvasFor(id) })),
  update: (change) => set({ recipe: clampRecipe(change(get().recipe)) }),
  applyPreset: (id) =>
    get().update((r) => ({ ...r, shape: applyShapePreset(r.shape, id) })),
  choosePalette: (id) => {
    const found = brandPalettes.find((p) => p.id === id)
    if (!found) return
    set({ paletteId: id })
    get().update((r) => ({ ...r, palette: found.palette }))
  },
  editStop: (index, hex) => {
    set({ paletteId: 'custom' })
    get().update((r) => ({ ...r, palette: setStop(r.palette, index, hex) }))
  },
  addPaletteStop: () => {
    set({ paletteId: 'custom' })
    get().update((r) => ({ ...r, palette: addStop(r.palette) }))
  },
  removePaletteStop: (index) => {
    set({ paletteId: 'custom' })
    get().update((r) => ({ ...r, palette: removeStop(r.palette, index) }))
  },
  // Picking a seed is the one place randomness is allowed, and it is seeded by the old
  // seed, so "New seed" is repeatable too.
  newSeed: () =>
    get().update((r) => ({
      ...r,
      seed: Math.floor(seededRandom(r.seed + 1)() * 999999),
    })),
}))

// A hook for browser tests: they set a recipe directly instead of dragging sliders.
if (import.meta.env.DEV) {
  ;(window as unknown as { haloStore: typeof useHaloStore }).haloStore = useHaloStore
}
