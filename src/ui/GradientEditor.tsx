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
import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { parseHex } from '../engine/hex'
import {
  MAX_RAMP_STOPS,
  MIDPOINT_RANGE,
  MIN_RAMP_STOPS,
  addRampStop,
  moveRampColors,
  previewStops,
  rampFromPalette,
  removeRampStop,
  resolveStops,
  reverseRamp,
  rowAfterMove,
  setRampStop,
  type Ramp,
  type RampEdit,
  type RampSpace,
  type RampStop,
} from '../engine/ramp'
import { Button, Select, Slider } from './controls'
import { beginAdjusting } from './prefs'
import { useHaloStore } from './store'

// The glow gradient of one shape, edited like in a design tool: a bar with a handle for
// each stop (click the bar to add one, drag a handle sideways to move it, drag it away or
// press Delete to remove it), and a list of the same stops with position, color and
// opacity. Selecting on the bar highlights the row and the other way round.

const percent = (v: number) => Math.round(v * 100)
const REMOVE_DISTANCE = 44

/** A whole-number percentage box that commits when you press Enter or leave it. */
function PercentField({
  label,
  value,
  onCommit,
}: {
  label: string
  value: number
  onCommit: (value: number) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const parsed = draft === null ? null : Number(draft.replace('%', '').trim())
  const invalid = draft !== null && (draft.trim() === '' || !Number.isFinite(parsed))
  const commit = () => {
    if (draft !== null && !invalid) onCommit(Math.min(100, Math.max(0, parsed!)) / 100)
    setDraft(null)
  }
  return (
    <label className="halo-grad-num">
      <span className="halo-grad-num-label">{label}</span>
      <input
        type="text"
        inputMode="numeric"
        className="ctl-input halo-grad-num-input"
        aria-label={label}
        aria-invalid={invalid || undefined}
        value={draft ?? String(percent(value))}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit()
          if (event.key === 'Escape') setDraft(null)
        }}
      />
      <span className="halo-grad-num-unit" aria-hidden="true">
        %
      </span>
    </label>
  )
}

interface RowProps {
  id: string
  index: number
  stop: RampStop
  hex: string
  palette: string[]
  selected: boolean
  canRemove: boolean
  onSelect: () => void
  onChange: (patch: Partial<RampStop>) => void
  onRemove: () => void
}

function StopRow({
  id,
  index,
  stop,
  hex,
  palette,
  selected,
  canRemove,
  onSelect,
  onChange,
  onRemove,
}: RowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id })
  const [hexDraft, setHexDraft] = useState<string | null>(null)
  const name = `Stop ${index + 1}`
  const source =
    stop.link === null ? 'custom' : String(Math.min(stop.link, palette.length - 1))
  return (
    <div
      ref={setNodeRef}
      className="halo-grad-row"
      data-selected={selected || undefined}
      data-dragging={isDragging || undefined}
      data-testid="halo-grad-row"
      style={{ transform: CSS.Transform.toString(transform), transition }}
      onPointerDownCapture={onSelect}
      onFocusCapture={onSelect}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        className="halo-stop-handle"
        aria-label={`Drag to move ${name}'s color and opacity`}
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
      <div className="halo-grad-fields">
        <div className="halo-grad-line">
          <input
            type="color"
            className="ctl-color-swatch"
            aria-label={`${name} color picker`}
            value={hex.toLowerCase()}
            onChange={(event) =>
              onChange({ color: event.target.value.toUpperCase(), link: null })
            }
          />
          <input
            type="text"
            className="ctl-input ctl-color-hex"
            aria-label={`${name} hex`}
            spellCheck={false}
            autoComplete="off"
            value={hexDraft ?? hex}
            aria-invalid={(hexDraft !== null && parseHex(hexDraft) === null) || undefined}
            onChange={(event) => {
              setHexDraft(event.target.value)
              const parsed = parseHex(event.target.value)
              if (parsed) onChange({ color: parsed, link: null })
            }}
            onBlur={() => setHexDraft(null)}
          />
          <select
            className="ctl-input halo-grad-source"
            aria-label={`${name} color source`}
            value={source}
            onChange={(event) =>
              event.target.value === 'custom'
                ? onChange({ link: null, color: hex })
                : onChange({ link: Number(event.target.value) })
            }
          >
            <option value="custom">Custom</option>
            {palette.map((_, i) => (
              <option key={i} value={String(i)}>
                Palette {i + 1}
              </option>
            ))}
          </select>
        </div>
        <div className="halo-grad-line">
          <PercentField
            label="Position"
            value={stop.position}
            onCommit={(position) => onChange({ position })}
          />
          <PercentField
            label="Opacity"
            value={stop.opacity}
            onCommit={(opacity) => onChange({ opacity })}
          />
          <button
            type="button"
            className="halo-grad-remove"
            aria-label={`Remove ${name}`}
            disabled={!canRemove}
            onClick={onRemove}
          >
            ×
          </button>
        </div>
      </div>
    </div>
  )
}

export function GradientEditor({ shapeIndex }: { shapeIndex: number }) {
  const ramp = useHaloStore((s) => s.recipe.shapes[shapeIndex]?.ramp)
  const palette = useHaloStore((s) => s.recipe.palette.stops)
  const updateShape = useHaloStore((s) => s.updateShape)
  const [selected, setSelected] = useState(0)
  const [removing, setRemoving] = useState<number | null>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ index: number } | null>(null)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const current = (): Ramp => useHaloStore.getState().recipe.shapes[shapeIndex].ramp
  const put = (next: Ramp) => updateShape(shapeIndex, { ramp: next })
  const commit = (edit: RampEdit) => {
    put(edit.ramp)
    setSelected(edit.index)
    return edit.index
  }

  if (!ramp) return null
  const resolved = resolveStops(ramp, palette)
  const previewCss = previewStops(ramp, palette)
    .map((p) => `${p.css} ${(p.position * 100).toFixed(1)}%`)
    .join(', ')
  const canRemove = ramp.stops.length > MIN_RAMP_STOPS
  const sel = Math.min(selected, ramp.stops.length - 1)

  const positionAt = (clientX: number) => {
    const box = barRef.current!.getBoundingClientRect()
    return Math.min(1, Math.max(0, (clientX - box.left) / box.width))
  }

  const addAt = (position: number) => {
    if (ramp.stops.length >= MAX_RAMP_STOPS) return
    commit(addRampStop(current(), position, palette))
  }

  const addInTheBiggestGap = () => {
    const stops = current().stops
    let best = { gap: -1, at: 0.5 }
    for (let i = 0; i < stops.length - 1; i++) {
      const gap = stops[i + 1].position - stops[i].position
      if (gap > best.gap)
        best = { gap, at: (stops[i].position + stops[i + 1].position) / 2 }
    }
    addAt(best.at)
  }

  // ---- the bar ----
  const startDrag = (event: PointerEvent<HTMLButtonElement>, index: number) => {
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { index }
    beginAdjusting()
    setSelected(index)
  }
  const moveDrag = (event: PointerEvent<HTMLButtonElement>) => {
    if (!drag.current) return
    const box = barRef.current!.getBoundingClientRect()
    const away = Math.abs(event.clientY - (box.top + box.height / 2))
    const off = away > REMOVE_DISTANCE && current().stops.length > MIN_RAMP_STOPS
    setRemoving(off ? drag.current.index : null)
    if (off) return
    const edit = setRampStop(current(), drag.current.index, {
      position: Math.round(positionAt(event.clientX) * 1000) / 1000,
    })
    drag.current.index = edit.index
    commit(edit)
  }
  const endDrag = () => {
    if (drag.current && removing !== null)
      commit(removeRampStop(current(), drag.current.index))
    drag.current = null
    setRemoving(null)
  }
  const handleKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = event.shiftKey ? 0.1 : 0.01
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      const position =
        current().stops[index].position + (event.key === 'ArrowLeft' ? -step : step)
      commit(
        setRampStop(current(), index, { position: Math.round(position * 1000) / 1000 }),
      )
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      if (current().stops.length > MIN_RAMP_STOPS)
        commit(removeRampStop(current(), index))
    }
  }

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const ids = ramp.stops.map((_, i) => `rs-${i}`)
    const from = ids.indexOf(String(active.id))
    const to = ids.indexOf(String(over.id))
    put(moveRampColors(current(), from, to))
    setSelected((s) => rowAfterMove(s, from, to))
  }

  const ids = ramp.stops.map((_, i) => `rs-${i}`)
  const midpointStop = sel < ramp.stops.length - 1 ? ramp.stops[sel] : null

  return (
    <div className="halo-grad" data-testid="halo-gradient">
      <div className="ctl-label">Glow gradient</div>
      <div className="halo-grad-bar-wrap">
        <div
          ref={barRef}
          className="halo-grad-bar"
          data-testid="halo-grad-bar"
          aria-hidden="true"
          onPointerDown={(event) => {
            if (
              event.target === event.currentTarget ||
              (event.target as HTMLElement).dataset.fill
            ) {
              addAt(positionAt(event.clientX))
            }
          }}
        >
          <div
            className="halo-grad-fill"
            data-fill="true"
            style={{ backgroundImage: `linear-gradient(to right, ${previewCss})` }}
          />
        </div>
        <div className="halo-grad-handles">
          {ramp.stops.map((stop, i) => (
            <button
              key={i}
              type="button"
              className="halo-grad-handle"
              data-testid="halo-grad-handle"
              data-selected={i === sel || undefined}
              data-removing={removing === i || undefined}
              aria-label={`Stop ${i + 1} at ${percent(stop.position)}%`}
              aria-pressed={i === sel}
              style={{
                left: `${stop.position * 100}%`,
                backgroundColor: resolved[i].hex,
              }}
              onPointerDown={(event) => startDrag(event, i)}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onFocus={() => setSelected(i)}
              onKeyDown={(event) => handleKey(event, i)}
            />
          ))}
        </div>
      </div>

      <div className="halo-row">
        <Button
          disabled={ramp.stops.length >= MAX_RAMP_STOPS}
          onClick={addInTheBiggestGap}
        >
          Add stop
        </Button>
        <Button onClick={() => put(reverseRamp(current()))}>Reverse</Button>
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[({ transform }) => ({ ...transform, x: 0 })]}
        onDragEnd={onDragEnd}
      >
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <div className="halo-grad-list" data-testid="halo-grad-list">
            {ramp.stops.map((stop, i) => (
              <StopRow
                key={ids[i]}
                id={ids[i]}
                index={i}
                stop={stop}
                hex={resolved[i].hex}
                palette={palette}
                selected={i === sel}
                canRemove={canRemove}
                onSelect={() => setSelected(i)}
                onChange={(patch) => commit(setRampStop(current(), i, patch))}
                onRemove={() => commit(removeRampStop(current(), i))}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>

      {midpointStop && (
        <Slider
          label={`Midpoint, stop ${sel + 1} to ${sel + 2}`}
          value={midpointStop.midpoint}
          min={MIDPOINT_RANGE[0]}
          max={MIDPOINT_RANGE[1]}
          step={0.01}
          format={(v) => `${percent(v)}%`}
          onChange={(midpoint) => commit(setRampStop(current(), sel, { midpoint }))}
        />
      )}

      <Select
        label="Blend colors in"
        value={ramp.space}
        onChange={(space) => put({ ...current(), space: space as RampSpace })}
        options={[
          { value: 'oklch', label: 'OKLCH (smooth)' },
          { value: 'srgb', label: 'sRGB' },
        ]}
      />
      <Button onClick={() => put(rampFromPalette(palette))}>Use palette colors</Button>
    </div>
  )
}
