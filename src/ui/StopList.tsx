import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ColorField } from './controls'
import { useHaloStore } from './store'

// The color stops, in order from the edge of the shape outward. Grab the handle at the left
// of a row and drag it up or down to change the order. Keyboard: Tab to a handle, Space to
// pick it up, arrow keys to move it, Space to drop.

const stayUpright = ({
  transform,
}: {
  transform: { x: number; y: number; scaleX: number; scaleY: number }
}) => ({
  ...transform,
  x: 0,
})

function StopRow({ id, index, hex }: { id: string; index: number; hex: string }) {
  const editStop = useHaloStore((s) => s.editStop)
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id })
  return (
    <div
      ref={setNodeRef}
      className="halo-stop-row"
      data-dragging={isDragging || undefined}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        className="halo-stop-handle"
        aria-label={`Drag to reorder color ${index + 1}`}
        {...attributes}
        {...listeners}
      >
        <svg
          width="12"
          height="16"
          viewBox="0 0 12 16"
          aria-hidden="true"
          fill="currentColor"
        >
          {[3, 8, 13].flatMap((y) =>
            [3, 9].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.4" />),
          )}
        </svg>
      </button>
      <div className="halo-stop-field">
        <ColorField
          label={`Stop ${index + 1}`}
          value={hex}
          onChange={(v) => editStop(index, v)}
        />
      </div>
    </div>
  )
}

export function StopList() {
  const stops = useHaloStore((s) => s.recipe.palette.stops)
  const movePaletteStop = useHaloStore((s) => s.movePaletteStop)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const ids = stops.map((_, i) => `stop-${i}`)

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    movePaletteStop(ids.indexOf(String(active.id)), ids.indexOf(String(over.id)))
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[stayUpright]}
      onDragEnd={onDragEnd}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <div className="halo-stops" data-testid="halo-stops">
          {stops.map((hex, i) => (
            <StopRow key={ids[i]} id={ids[i]} index={i} hex={hex} />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  )
}
