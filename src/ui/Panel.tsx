import { MAX_STOPS, MIN_STOPS } from '../engine/color'
import { LIMITS, type Recipe } from '../engine/recipe'
import { Button, ColorField, Section, Select, Slider, Toggle } from './controls'
import { brandPalettes, useHaloStore } from './store'
import { ThemeToggle } from './ThemeToggle'
import './panel.css'

const pct = (v: number) => `${Math.round(v * 100)}%`
const deg = (v: number) => `${Math.round(v)}°`

/** Halo's control panel, built from the themed controls. */
export function Panel() {
  const recipe = useHaloStore((s) => s.recipe)
  const paletteId = useHaloStore((s) => s.paletteId)
  const { update, applyPreset, choosePalette, editStop, newSeed } =
    useHaloStore.getState()
  const { addPaletteStop, removePaletteStop } = useHaloStore.getState()

  const shape = (key: keyof Recipe['shape']) => (value: number) =>
    update((r) => ({ ...r, shape: { ...r.shape, [key]: value } }))
  const light = (key: keyof Recipe['light']) => (value: number) =>
    update((r) => ({ ...r, light: { ...r.light, [key]: value } }))
  const grain = (key: keyof Recipe['grain']) => (value: number) =>
    update((r) => ({ ...r, grain: { ...r.grain, [key]: value } }))

  const { stops } = recipe.palette
  const paletteOptions = [
    ...brandPalettes.map((p) => ({ value: p.id, label: p.palette.name })),
    ...(paletteId === 'custom' ? [{ value: 'custom', label: 'Custom' }] : []),
  ]

  return (
    <aside className="halo-panel" data-testid="halo-panel" aria-label="Halo controls">
      <Section title="Shape">
        <div className="halo-row">
          <Button onClick={() => applyPreset('circle')}>Circle</Button>
          <Button onClick={() => applyPreset('rectangle')}>Rectangle</Button>
        </div>
        <Slider
          label="Width"
          value={recipe.shape.width}
          onChange={shape('width')}
          min={LIMITS.width[0]}
          max={LIMITS.width[1]}
          step={0.01}
          format={pct}
        />
        <Slider
          label="Height"
          value={recipe.shape.height}
          onChange={shape('height')}
          min={LIMITS.height[0]}
          max={LIMITS.height[1]}
          step={0.01}
          format={pct}
        />
        <Slider
          label="Corner roundness"
          value={recipe.shape.roundness}
          onChange={shape('roundness')}
          min={0}
          max={1}
          step={0.01}
          format={pct}
        />
        <Slider
          label="Rotation"
          value={recipe.shape.rotation}
          onChange={shape('rotation')}
          min={-180}
          max={180}
          step={1}
          format={deg}
        />
        <Slider
          label="Position X"
          value={recipe.shape.x}
          onChange={shape('x')}
          min={0}
          max={1}
          step={0.01}
          format={pct}
        />
        <Slider
          label="Position Y"
          value={recipe.shape.y}
          onChange={shape('y')}
          min={0}
          max={1}
          step={0.01}
          format={pct}
        />
      </Section>
      <Section title="Aura">
        <Slider
          label="Spread"
          value={recipe.spread}
          onChange={(v) => update((r) => ({ ...r, spread: v }))}
          min={LIMITS.spread[0]}
          max={LIMITS.spread[1]}
          step={0.01}
          format={pct}
        />
        <Slider
          label="Layers"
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
      </Section>
      <Section title="Light">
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
          label="Softness"
          value={recipe.light.softness}
          onChange={light('softness')}
          min={0}
          max={1}
          step={0.01}
          format={pct}
        />
        <Slider
          label="Intensity"
          value={recipe.light.intensity}
          onChange={light('intensity')}
          min={0}
          max={1}
          step={0.01}
          format={pct}
        />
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
        <Slider
          label="Size"
          value={recipe.grain.size}
          onChange={grain('size')}
          min={1}
          max={8}
          step={0.5}
        />
      </Section>
      <Section title="Color">
        <Select
          label="Palette"
          value={paletteId}
          onChange={choosePalette}
          options={paletteOptions}
        />
        {stops.map((hex, i) => (
          <ColorField
            key={i}
            label={`Stop ${i + 1}`}
            value={hex}
            onChange={(v) => editStop(i, v)}
          />
        ))}
        <div className="halo-row">
          <Button disabled={stops.length >= MAX_STOPS} onClick={addPaletteStop}>
            Add color
          </Button>
          <Button
            disabled={stops.length <= MIN_STOPS}
            onClick={() => removePaletteStop(stops.length - 1)}
          >
            Remove last
          </Button>
        </div>
        <Toggle
          label="Dark canvas"
          checked={recipe.canvasBase === 'dark'}
          onChange={(dark) =>
            update((r) => ({ ...r, canvasBase: dark ? 'dark' : 'light' }))
          }
        />
      </Section>
      <Section title="Seed">
        <Slider
          label="Seed"
          value={recipe.seed}
          onChange={(v) => update((r) => ({ ...r, seed: v }))}
          min={0}
          max={LIMITS.seed[1]}
          step={1}
        />
        <Button onClick={newSeed}>New seed</Button>
      </Section>
      <Section title="Interface">
        <ThemeToggle />
      </Section>
    </aside>
  )
}
