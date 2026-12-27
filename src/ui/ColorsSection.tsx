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
import { MAX_STOPS, MIN_STOPS } from '../engine/color'
import { Button, ColorPicker } from './controls'
import { useHaloStore } from './store'

// The one palette, as a row of swatches (2 to 5 colors). Click a swatch to change the
// color. Drag a swatch to reorder; the bar underneath shows what the order does. Colors are
// called Color 1, Color 2 ... and the order runs from the center of a shape to its edge.

function Swatch({ id, index, hex }: { id: string; index: number; hex: string }) {
  const editStop = useHaloStore((s) => s.editStop)
  const count = useHaloStore((s) => s.recipe.palette.stops.length)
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
