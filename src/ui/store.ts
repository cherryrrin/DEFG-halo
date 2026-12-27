import { create } from 'zustand'
import { brands, defaultBrandId } from '../brands'
import { addStop, createPalette, moveStop, removeStop, setStop } from '../engine/palette'
import {
  applyShapePreset,
  changeShapeType,
  createShape,
  MAX_SHAPES,
  reconcileFill,
  type ShapeLayer,
  type ShapeType,
  canvasFor,
  type CanvasPresetId,
  clampRecipe,
  createDefaultRecipe,
  type Recipe,
  type ShapePresetId,
} from '../engine/recipe'
import { MAX_STOPS } from '../engine/color'
import { layoutForWidth } from './layout'
import { reconcileRamp, type PaletteChange } from '../engine/ramp'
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
  /** Motion is playing. Starts paused when the device asks for reduced motion. */
  playing: boolean
  setPlaying: (playing: boolean) => void
  setCanvasPreset: (id: CanvasPresetId) => void
  /** Which brand palette is selected, or 'custom' once a color was edited. */
  paletteId: string
  /** Replace the recipe with a changed copy; numbers are kept in range. */
  update: (change: (recipe: Recipe) => Recipe) => void
  /** Which shape in the list the panel is editing. */
  selectedShape: number
  selectShape: (index: number) => void
  /** Change one shape. */
  updateShape: (index: number, patch: Partial<ShapeLayer>) => void
  addShape: (type?: ShapeType) => void
  removeShape: (index: number) => void
  duplicateShape: (index: number) => void
  /** Move a shape earlier (down in the picture) or later (on top). */
  moveShape: (index: number, delta: -1 | 1) => void
  /** Circle and Rectangle: set the selected shape's sliders. */
  applyPreset: (id: ShapePresetId) => void
  choosePalette: (id: string) => void
  editStop: (index: number, hex: string) => void
  addPaletteStop: () => void
  /** Use these colors (2 to 5) as the gradient: the colors of the shapes. */
  applyStops: (stops: string[], name: string) => void
  removePaletteStop: (index: number) => void
  /** Drag a color stop to a new place in the order. Shapes keep their color. */
  movePaletteStop: (from: number, to: number) => void
  newSeed: () => void
}

/** True when the device asks for less motion (an accessibility setting). */
export function prefersReducedMotion(): boolean {
  return (
    typeof matchMedia === 'function' &&
    matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

/** The picture a new visit starts with. Phones start with one halo layer fewer, to stay smooth. */
function startingRecipe(): Recipe {
  const recipe = createDefaultRecipe(brandPalettes[0].palette)
  return layoutForWidth(window.innerWidth) === 'mobile'
    ? { ...recipe, layers: Math.max(1, recipe.layers - 1) }
    : recipe
}

/** Swap in a new palette, and let each shape's gradient follow (see reconcileRamp). */
function withPalette(
  r: Recipe,
  palette: Recipe['palette'],
  change: PaletteChange,
): Recipe {
  return {
    ...r,
    palette,
    // "All colors" and "One color" shapes are rebuilt from the palette by clampRecipe;
    // custom gradients keep their edits and their links follow the colors.
    shapes: r.shapes.map((shape) => ({
      ...shape,
      fill: reconcileFill(shape.fill, r.palette.stops.length, change),
      ramp: reconcileRamp(shape.ramp, r.palette.stops, palette.stops, change),
    })),
  }
}

export const useHaloStore = create<HaloState>((set, get) => ({
  recipe: start.recipe ?? startingRecipe(),
  paletteId: start.recipe ? paletteIdFor(start.recipe) : brandPalettes[0].id,
  notice: start.notice,
  setNotice: (notice) => set({ notice }),
  loadRecipe: (recipe) =>
    set({ recipe, paletteId: paletteIdFor(recipe), selectedShape: 0 }),
  phase: null,
  setPhase: (phase) => set({ phase }),
  playing: !prefersReducedMotion(),
  setPlaying: (playing) => set({ playing }),
  setCanvasPreset: (id) => get().update((r) => ({ ...r, canvas: canvasFor(id) })),
  update: (change) => set({ recipe: clampRecipe(change(get().recipe)) }),
  selectedShape: 0,
  selectShape: (index) => set({ selectedShape: index }),
  updateShape: (index, patch) =>
    get().update((r) => ({
      ...r,
      shapes: r.shapes.map((shape, i) => {
        if (i !== index) return shape
        // Changing the type also resets the few sliders that mean different things per type.
        const { type, ...rest } = patch
        return type && type !== shape.type
          ? changeShapeType(shape, type, rest)
          : { ...shape, ...patch }
      }),
    })),
  addShape: (type = 'ellipse') => {
    const count = get().recipe.shapes.length
    if (count >= MAX_SHAPES) return
    // New shapes land in different spots so they don't hide each other.
    const spots = [
      [0.32, 0.55],
      [0.68, 0.45],
      [0.4, 0.3],
      [0.6, 0.7],
      [0.5, 0.5],
    ]
    const [x, y] = spots[(count - 1) % spots.length]
    get().update((r) => ({
      ...r,
      shapes: [
        ...r.shapes,
        createShape(type, {
          x,
          y,
          width: 0.3,
          height: 0.3,
          size: 0.3,
          radius: 0.18,
          length: 0.5,
          spread: 0.4,
        }),
      ],
    }))
    set({ selectedShape: count })
  },
  removeShape: (index) => {
    if (get().recipe.shapes.length <= 1) return
    get().update((r) => ({ ...r, shapes: r.shapes.filter((_, i) => i !== index) }))
    set({
      selectedShape: Math.max(
        0,
        Math.min(get().selectedShape, get().recipe.shapes.length - 1),
      ),
    })
  },
  duplicateShape: (index) => {
    const { shapes } = get().recipe
    if (shapes.length >= MAX_SHAPES) return
    const copy = {
      ...shapes[index],
      x: shapes[index].x + 0.06,
      y: shapes[index].y + 0.06,
    }
    get().update((r) => ({
      ...r,
      shapes: [...r.shapes.slice(0, index + 1), copy, ...r.shapes.slice(index + 1)],
    }))
    set({ selectedShape: index + 1 })
  },
  moveShape: (index, delta) => {
    const to = index + delta
    const shapes = [...get().recipe.shapes]
    if (to < 0 || to >= shapes.length) return
    ;[shapes[index], shapes[to]] = [shapes[to], shapes[index]]
    get().update((r) => ({ ...r, shapes }))
    set({ selectedShape: to })
  },
  applyPreset: (id) => {
    const index = Math.min(get().selectedShape, get().recipe.shapes.length - 1)
    get().update((r) => ({
      ...r,
      shapes: r.shapes.map((shape, i) =>
        i === index ? applyShapePreset(shape, id) : shape,
      ),
    }))
  },
  choosePalette: (id) => {
    const found = brandPalettes.find((p) => p.id === id)
    if (!found) return
    set({ paletteId: id })
    get().update((r) => withPalette(r, found.palette, { kind: 'replace' }))
  },
  editStop: (index, hex) => {
    set({ paletteId: 'custom' })
    get().update((r) => ({ ...r, palette: setStop(r.palette, index, hex) }))
  },
  applyStops: (stops, name) => {
    set({ paletteId: 'custom' })
    get().update((r) =>
      withPalette(r, createPalette(name, stops.slice(0, MAX_STOPS)), { kind: 'replace' }),
    )
  },
  addPaletteStop: () => {
    set({ paletteId: 'custom' })
    get().update((r) => withPalette(r, addStop(r.palette), { kind: 'add' }))
  },
  removePaletteStop: (index) => {
    set({ paletteId: 'custom' })
    get().update((r) =>
      withPalette(r, removeStop(r.palette, index), { kind: 'remove', index }),
    )
  },
  movePaletteStop: (from, to) => {
    set({ paletteId: 'custom' })
    get().update((r) =>
      withPalette(r, moveStop(r.palette, from, to), { kind: 'move', from, to }),
    )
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
