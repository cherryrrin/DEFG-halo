import {
  DndContext,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  horizontalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useRef, useState, type DragEvent } from 'react'
import { MAX_STOPS, MIN_STOPS } from '../engine/color'
import { colorsForMode, groupColors, modesOf, uniqueHexes } from '../engine/import'
import { Disclosure } from './Advanced'
import { Button, ColorPicker, Select } from './controls'
import { useImportStore } from './importStore'
import { usePaletteSwatches } from './pickerSwatches'
import { useHaloStore } from './store'

// The one palette, as a row of swatches (2 to 5 colors). Click a swatch to change the
// color. Drag a swatch to reorder; the bar underneath shows what the order does. Colors are
// called Color 1, Color 2 ... and the order runs from the center of a shape to its edge.

function Swatch({ id, index, hex }: { id: string; index: number; hex: string }) {
  const editStop = useHaloStore((s) => s.editStop)
  const count = useHaloStore((s) => s.recipe.palette.stops.length)
  const swatches = usePaletteSwatches()
  const movePaletteStop = useHaloStore((s) => s.movePaletteStop)
  const removePaletteStop = useHaloStore((s) => s.removePaletteStop)
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id })
  const name = `Color ${index + 1}`
  return (
    <div
      ref={setNodeRef}
      className="halo-swatch-slot"
      data-dragging={isDragging || undefined}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      <ColorPicker
        label={name}
        swatchGroups={swatches}
        value={hex}
        onChange={(v) => editStop(index, v)}
        triggerProps={{ ...attributes, ...listeners, 'data-testid': 'halo-color-swatch' }}
      >
        <Button
          disabled={index === 0}
          aria-label={`Move ${name} earlier`}
          onClick={() => movePaletteStop(index, index - 1)}
        >
          ← Earlier
        </Button>
        <Button
          disabled={index === count - 1}
          aria-label={`Move ${name} later`}
          onClick={() => movePaletteStop(index, index + 1)}
        >
          Later →
        </Button>
        <Button
          disabled={count <= MIN_STOPS}
          aria-label={`Remove ${name}`}
          onClick={() => removePaletteStop(index)}
        >
          Remove
        </Button>
      </ColorPicker>
    </div>
  )
}

export function ColorSwatches() {
  const stops = useHaloStore((s) => s.recipe.palette.stops)
  const movePaletteStop = useHaloStore((s) => s.movePaletteStop)
  const addPaletteStop = useHaloStore((s) => s.addPaletteStop)
  // A mouse starts a drag after a few pixels; a finger needs a short press, so scrolling the
  // sheet still works. The keyboard alternative is Earlier / Later inside each picker.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  )
  const ids = stops.map((_, i) => `color-${i}`)
  const full = stops.length >= MAX_STOPS

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    movePaletteStop(ids.indexOf(String(active.id)), ids.indexOf(String(over.id)))
  }

  const bar = `linear-gradient(in oklch to right, ${stops.join(', ')})`
  return (
    <div className="halo-colors" data-testid="halo-colors">
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={onDragEnd}
      >
        <SortableContext items={ids} strategy={horizontalListSortingStrategy}>
          <div className="halo-swatch-row">
            {stops.map((hex, i) => (
              <Swatch key={ids[i]} id={ids[i]} index={i} hex={hex} />
            ))}
            {!full && (
              <button
                type="button"
                className="halo-swatch-add"
                aria-label="Add a color"
                onClick={addPaletteStop}
              >
                +
              </button>
            )}
          </div>
        </SortableContext>
      </DndContext>
      {full && (
        <p className="halo-note" data-testid="halo-colors-max">
          5 max
        </p>
      )}
      <div className="halo-order">
        <div className="halo-order-bar" style={{ background: bar }} aria-hidden="true" />
        <div className="halo-order-labels">
          <span>Center</span>
          <span aria-hidden="true">→</span>
          <span>Edge</span>
        </div>
        <p className="halo-note">
          Colors run from the center of a shape out to its edge.
        </p>
      </div>
    </div>
  )
}

const ACCEPT = '.jpg,.jpeg,.png,.webp,.zip,.json,.css,.svg'

/**
 * "From image or file": drop or choose a picture or a token file and the palette is filled
 * straight away with its best colors (with an Undo). The other colors wait underneath.
 * Everything is read in the browser; nothing is uploaded.
 */
export function ImportColors() {
  const s = useImportStore()
  const palette = useHaloStore((state) => state.recipe.palette.stops)
  const palettePicked = new Set(palette)
  const fileInput = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  const modes = modesOf(s.imported)
  const inView = colorsForMode(s.imported, s.mode)
  const more = inView.filter((c) => !palettePicked.has(c.hex))
  const groups = groupColors(more, s.groupBy)
  const hasPaths = inView.some((c) => c.path.length > 1)
  const total = uniqueHexes(more).length

  const onDrop = (event: DragEvent) => {
    event.preventDefault()
    setDragging(false)
    void s.addFiles([...event.dataTransfer.files])
  }

  return (
    <div className="halo-import">
      <div
        className={`halo-drop${dragging ? ' halo-drop-active' : ''}`}
        data-testid="halo-dropzone"
        onDragOver={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <Button disabled={s.busy} onClick={() => fileInput.current?.click()}>
          From image or file
        </Button>
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          accept={ACCEPT}
          aria-label="Color files"
          onChange={(event) => {
            void s.addFiles([...(event.target.files ?? [])])
            event.target.value = ''
          }}
        />
        <p className="halo-note">
          Or drop a picture, .zip, .json, .css or .svg here. Files stay in your browser.
        </p>
      </div>

      {s.message && (
        <p className="halo-note" role="status" data-testid="halo-import-message">
          {s.message}{' '}
          {s.undo && palette.join() === s.undo.after.join() && (
            <button type="button" className="halo-link-button" onClick={s.undoFill}>
              Undo
            </button>
          )}
        </p>
      )}

      {total > 0 && (
        <Disclosure
          title={`More colors from this file (${total})`}
          testId="halo-more-colors"
        >
          {modes.length > 1 && (
            <Select
              label="Mode"
              value={s.mode ?? modes[0]}
              onChange={s.setMode}
              options={modes.map((m) => ({ value: m, label: m }))}
            />
          )}
          {hasPaths && (
            <Select
              label="Group by"
              value={s.groupBy}
              onChange={(v) => s.setGroupBy(v as 'scale' | 'name')}
              options={[
                { value: 'scale', label: 'Scale' },
                { value: 'name', label: 'Token name' },
              ]}
            />
          )}
          <p className="halo-note">Tap a color to add it (up to {MAX_STOPS}).</p>
          <div className="halo-swatch-groups" data-testid="halo-import-swatches">
            {groups.map((group) => (
              <div key={group.name} className="halo-swatch-group">
                <div className="halo-swatch-title">{group.name}</div>
                <div className="halo-swatches">
                  {group.colors.map((color, i) => {
                    const label = color.path.length ? color.path.join('/') : color.hex
                    return (
                      <button
                        key={`${color.hex}-${i}`}
                        type="button"
                        className="halo-chip"
                        aria-label={`${label} ${color.hex}`}
                        style={{ background: color.hex }}
                        onClick={() => s.addToPalette(color.hex)}
                      />
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </Disclosure>
      )}
    </div>
  )
}

/** A list of HEX colors (or rgb() / hsl()) typed or pasted: fills the palette like a file. */
export function PasteColors() {
  const addPasted = useImportStore((s) => s.addPasted)
  const [pasted, setPasted] = useState('')
  return (
    <>
      <textarea
        className="halo-paste"
        aria-label="Paste HEX colors"
        placeholder="#F6333F, #941F26, FBADB2"
        rows={2}
        value={pasted}
        onChange={(event) => setPasted(event.target.value)}
      />
      <Button
        onClick={() => {
          addPasted(pasted)
          setPasted('')
        }}
      >
        Use pasted colors
      </Button>
    </>
  )
}
