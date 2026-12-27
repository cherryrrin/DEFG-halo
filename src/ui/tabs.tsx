import {
  CANVAS_PRESETS,
  LIMITS,
  SHAPE_CONTROLS,
  SHAPE_CONTROL_LABELS,
  SHAPE_LIMITS,
  SHAPE_TYPES,
  SHAPE_STEPS,
  MAX_SHAPES,
  type ShapeFill,
  type ShapeKey,
  type ShapeType,
  LOOP_DURATIONS,
  MOTION_MODES,
  type CanvasPresetId,
  type MotionMode,
  type Recipe,
} from '../engine/recipe'
import { Button, Section, Select, Slider, Toggle } from './controls'
import { useHaloStore } from './store'
import { GradientEditor } from './GradientEditor'
import { Advanced } from './Advanced'
import { ColorSwatches, ImportColors, PasteColors } from './ColorsSection'
import { ExportSection } from './ExportSection'
import { useLayout } from './layout'
import { usePrefs } from './prefs'
import { ThemeToggle } from './ThemeToggle'
import './panel.css'

const pct = (v: number) => `${Math.round(v * 100)}%`
const deg = (v: number) => `${Math.round(v)}°`

const WHOLE: ShapeKey[] = ['sides']
const DEGREES: ShapeKey[] = ['rotation', 'sweep']

/** A slider for one number of the selected shape. */
function ShapeSlider({ name, label }: { name: ShapeKey; label?: string }) {
  const selectedShape = useHaloStore((s) => s.selectedShape)
  const shapes = useHaloStore((s) => s.recipe.shapes)
  const index = Math.min(selectedShape, shapes.length - 1)
  const [min, max] = SHAPE_LIMITS[name]
  return (
    <Slider
      label={label ?? SHAPE_CONTROL_LABELS[name]}
      value={shapes[index][name]}
      onChange={(v) => useHaloStore.getState().updateShape(index, { [name]: v })}
      min={min}
      max={max}
      step={SHAPE_STEPS[name] ?? 0.01}
      format={WHOLE.includes(name) ? String : DEGREES.includes(name) ? deg : pct}
    />
  )
}

/** Everything the panel sections read from the store, shared by all the tabs. */
const fillValue = (fill: ShapeFill) =>
  fill.mode === 'one' ? `one-${fill.index}` : fill.mode
const fillFromValue = (value: string): ShapeFill =>
  value.startsWith('one-')
    ? { mode: 'one', index: Number(value.slice(4)) }
    : value === 'custom'
      ? { mode: 'custom' }
      : { mode: 'all' }

function usePanelState() {
  const recipe = useHaloStore((s) => s.recipe)
  const selectedShape = useHaloStore((s) => s.selectedShape)
  const { update, applyPreset, newSeed, setCanvasPreset } = useHaloStore.getState()
  const { selectShape, updateShape, addShape, removeShape, duplicateShape, moveShape } =
    useHaloStore.getState()

  const index = Math.min(selectedShape, recipe.shapes.length - 1)
  const shape = recipe.shapes[index]
  const light = (key: keyof Recipe['light']) => (value: number) =>
    update((r) => ({ ...r, light: { ...r.light, [key]: value } }))
  const grain = (key: keyof Recipe['grain']) => (value: number) =>
    update((r) => ({ ...r, grain: { ...r.grain, [key]: value } }))

  return {
    recipe,
    index,
    shape,
    light,
    grain,
    update,
    applyPreset,
    newSeed,
    setCanvasPreset,
    selectShape,
    updateShape,
    addShape,
    removeShape,
    duplicateShape,
    moveShape,
  }
}

export function ShapesTab() {
  const {
    recipe,
    index,
    shape,
    update,
    applyPreset,
    newSeed,
    setCanvasPreset,
    selectShape,
    updateShape,
    addShape,
    removeShape,
    duplicateShape,
    moveShape,
  } = usePanelState()
  return (
    <>
      <Section title="Canvas">
        <Select
          label="Format"
          value={recipe.canvas.preset}
          onChange={(id) => setCanvasPreset(id as CanvasPresetId)}
          options={[
            ...(Object.keys(CANVAS_PRESETS) as CanvasPresetId[]).map((id) => ({
              value: id,
              label: CANVAS_PRESETS[id].label,
            })),
            ...(recipe.canvas.preset === 'custom'
              ? [{ value: 'custom', label: 'Custom size' }]
              : []),
          ]}
        />
        <Select
          label="Background"
          value={recipe.canvasBase}
          onChange={(base) =>
            update((r) => ({ ...r, canvasBase: base === 'light' ? 'light' : 'dark' }))
          }
          options={[
            { value: 'dark', label: 'Dark' },
            { value: 'light', label: 'Light' },
          ]}
        />
      </Section>
      <Section title="Shapes">
        <ol className="halo-shapes" data-testid="halo-shapes">
          {recipe.shapes.map((item, i) => (
            <li key={i}>
              <button
                type="button"
                className="halo-shape-row"
                aria-pressed={i === index}
                onClick={() => selectShape(i)}
              >
                {i + 1}. {SHAPE_TYPES.find((t) => t.id === item.type)?.label}
              </button>
            </li>
          ))}
        </ol>
        <div className="halo-row">
          <Button
            disabled={recipe.shapes.length >= MAX_SHAPES}
            onClick={() => addShape()}
          >
            Add shape
          </Button>
          <Button
            disabled={recipe.shapes.length >= MAX_SHAPES}
            onClick={() => duplicateShape(index)}
          >
            Duplicate
          </Button>
          <Button disabled={recipe.shapes.length <= 1} onClick={() => removeShape(index)}>
            Remove
          </Button>
        </div>
        <div className="halo-row">
          <Button disabled={index === 0} onClick={() => moveShape(index, -1)}>
            Move down
          </Button>
          <Button
            disabled={index === recipe.shapes.length - 1}
            onClick={() => moveShape(index, 1)}
          >
            Move up
          </Button>
        </div>
        <Select
          label="Shape type"
          value={shape.type}
          onChange={(type) => updateShape(index, { type: type as ShapeType })}
          options={SHAPE_TYPES.map((t) => ({ value: t.id, label: t.label }))}
        />
        <div className="halo-row">
          <Button onClick={() => applyPreset('circle')}>Circle</Button>
          <Button onClick={() => applyPreset('rectangle')}>Rectangle</Button>
        </div>
        {SHAPE_CONTROLS[shape.type].map((key) => (
          <ShapeSlider key={`${index}-${key}`} name={key} />
        ))}
        {(['x', 'y'] as ShapeKey[]).map((key) => (
          <ShapeSlider key={`${index}-${key}`} name={key} />
        ))}
        <Select
          label="Color"
          value={fillValue(shape.fill)}
          onChange={(v) => updateShape(index, { fill: fillFromValue(v) })}
          options={[
            { value: 'all', label: 'All colors' },
            ...recipe.palette.stops.map((_, i) => ({
              value: `one-${i}`,
              label: `Color ${i + 1}`,
            })),
            { value: 'custom', label: 'Custom gradient' },
          ]}
        />
        {shape.fill.mode === 'custom' && <GradientEditor shapeIndex={index} />}
        <Button
          onClick={newSeed}
          title="Try a different version of this picture: same colors and shapes, new organic detail."
        >
          Shuffle variation
        </Button>
        <Advanced id="shapes">
          {(['rotation', 'retention', 'opacity'] as ShapeKey[]).map((key) => (
            <ShapeSlider key={`${index}-${key}`} name={key} />
          ))}
          <Slider
            label="Seed"
            value={recipe.seed}
            onChange={(v) => update((r) => ({ ...r, seed: v }))}
            min={0}
            max={LIMITS.seed[1]}
            step={1}
          />
        </Advanced>
      </Section>
      <Section title="Glow softness">
        <ShapeSlider key={`${index}-spread`} name="spread" label="Softness" />
        <Advanced id="softness">
          <Slider
            label="Halo layers"
            value={recipe.layers}
            onChange={(v) => update((r) => ({ ...r, layers: v }))}
            min={1}
            max={6}
            step={1}
          />
          <Slider
            label="Warp"
            value={recipe.warp}
            onChange={(v) => update((r) => ({ ...r, warp: v }))}
            min={0}
            max={1}
            step={0.01}
            format={pct}
          />
        </Advanced>
      </Section>
    </>
  )
}

export function ColorTab() {
  return (
    <>
      <Section title="Colors">
        <ColorSwatches />
        <ImportColors />
        <Advanced id="colors">
          <PasteColors />
        </Advanced>
      </Section>
    </>
  )
}

export function LightTab() {
  const { recipe, light, grain } = usePanelState()
  return (
    <>
      <Section title="Light">
        <Slider
          label="Intensity"
          value={recipe.light.intensity}
          onChange={light('intensity')}
          min={0}
          max={1}
          step={0.01}
          format={pct}
        />
        <Advanced id="light">
          <Slider
            label="Direction"
            value={recipe.light.angle}
            onChange={light('angle')}
            min={-180}
            max={180}
            step={1}
            format={deg}
          />
          <Slider
            label="Light softness"
            value={recipe.light.softness}
            onChange={light('softness')}
            min={0}
            max={1}
            step={0.01}
            format={pct}
          />
        </Advanced>
      </Section>
      <Section title="Grain">
        <Slider
          label="Amount"
          value={recipe.grain.amount}
          onChange={grain('amount')}
          min={0}
          max={1}
          step={0.01}
          format={pct}
        />
        <Advanced id="grain">
          <Slider
            label="Size"
            value={recipe.grain.size}
            onChange={grain('size')}
            min={1}
            max={8}
            step={0.5}
          />
        </Advanced>
      </Section>
    </>
  )
}

/** Speed is the loop length in plain words. Other lengths (set under Advanced) show as "Custom". */
const SPEEDS = [
  { value: 'slow', label: 'Slow', seconds: 16 },
  { value: 'medium', label: 'Medium', seconds: 8 },
  { value: 'fast', label: 'Fast', seconds: 4 },
] as const

export function MotionTab() {
  const playing = useHaloStore((s) => s.playing)
  const { setPlaying } = useHaloStore.getState()
  const { recipe, update } = usePanelState()
  const still = recipe.motion.mode === 'still'
  const speed =
    SPEEDS.find((x) => x.seconds === recipe.motion.duration)?.value ?? 'custom'
  return (
    <>
      <Section title="Motion">
        <Select
          label="Motion"
          value={recipe.motion.mode}
          onChange={(mode) =>
            update((r) => ({ ...r, motion: { ...r.motion, mode: mode as MotionMode } }))
          }
          options={MOTION_MODES.map((m) => ({ value: m.id, label: m.label }))}
        />
        <Select
          label="Speed"
          value={speed}
          disabled={still}
          onChange={(v) => {
            const seconds = SPEEDS.find((x) => x.value === v)?.seconds
            if (seconds)
              update((r) => ({ ...r, motion: { ...r.motion, duration: seconds } }))
          }}
          options={[
            ...SPEEDS.map(({ value, label }) => ({ value, label })),
            ...(speed === 'custom'
              ? [{ value: 'custom', label: `Custom (${recipe.motion.duration} s)` }]
              : []),
          ]}
        />
        <Button
          disabled={still}
          aria-pressed={playing}
          onClick={() => setPlaying(!playing)}
        >
          {playing ? 'Pause motion' : 'Play motion'}
        </Button>
        <Advanced id="motion">
          <Select
            label="Loop length"
            value={String(recipe.motion.duration)}
            disabled={still}
            onChange={(v) =>
              update((r) => ({ ...r, motion: { ...r.motion, duration: Number(v) } }))
            }
            options={LOOP_DURATIONS.map((d) => ({
              value: String(d),
              label: `${d} seconds`,
            }))}
          />
          <Slider
            label="Strength"
            value={recipe.motion.strength}
            disabled={still}
            onChange={(v) =>
              update((r) => ({ ...r, motion: { ...r.motion, strength: v } }))
            }
            min={0}
            max={1}
            step={0.01}
            format={pct}
          />
        </Advanced>
      </Section>
    </>
  )
}

export function ExportTab() {
  const layout = useLayout()
  const fade = usePrefs((s) => s.fadeWhileAdjusting)
  const setFade = usePrefs((s) => s.setFadeWhileAdjusting)
  return (
    <>
      <ExportSection />
      <Section title="App">
        <ThemeToggle />
        {layout === 'mobile' && (
          <Toggle
            label="Fade controls while dragging"
            checked={fade}
            onChange={setFade}
          />
        )}
      </Section>
    </>
  )
}
