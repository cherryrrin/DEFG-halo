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
import { readRecipeFromHash } from '../engine/share'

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

/** The palette id to show for a recipe: a brand palette if the stops match, else 'custom'. */
function paletteIdFor(recipe: Recipe): string {
  const same = brandPalettes.find(
    (p) => p.palette.stops.join() === recipe.palette.stops.join(),
  )
  return same?.id ?? 'custom'
}

/** A recipe from the link's hash, or a plain-language problem. Run once at startup. */
function startFromLink(): { recipe: Recipe | null; notice: string | null } {
  try {
    return { recipe: readRecipeFromHash(window.location.hash), notice: null }
  } catch (error) {
    return {
      recipe: null,
      notice: `${error instanceof Error ? error.message : 'This link could not be read.'} Showing the default picture instead.`,
    }
  }
}
const start = startFromLink()

interface HaloState {
  /** A short message about the last link, file or export. */
  notice: string | null
  setNotice: (notice: string | null) => void
  /** Replace the whole recipe (opened file or link). */
  loadRecipe: (recipe: Recipe) => void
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
  /** Use these colors (2 to 4) as the gradient: the colors of the shapes. */
  applyStops: (stops: string[], name: string) => void
  removePaletteStop: (index: number) => void
  newSeed: () => void
}

export const useHaloStore = create<HaloState>((set, get) => ({
  recipe: start.recipe ?? createDefaultRecipe(brandPalettes[0].palette),
  paletteId: start.recipe ? paletteIdFor(start.recipe) : brandPalettes[0].id,
  notice: start.notice,
  setNotice: (notice) => set({ notice }),
  loadRecipe: (recipe) => set({ recipe, paletteId: paletteIdFor(recipe) }),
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
  applyStops: (stops, name) => {
    set({ paletteId: 'custom' })
    get().update((r) => ({ ...r, palette: createPalette(name, stops.slice(0, 4)) }))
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
