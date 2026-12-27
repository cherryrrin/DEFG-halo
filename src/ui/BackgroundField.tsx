import { useMemo, useRef, useState } from 'react'
import {
  BRAND_BACKGROUNDS,
  DEFAULT_GRADIENT_ANGLE,
  backgroundColors,
  hasLowContrast,
  type Background,
} from '../engine/background'
import { bakeRamp } from '../engine/ramp'
import { Button, PickerBody, PickerPopover } from './controls'
import { parseHex } from './controls/colorInput'
import { usePrefs } from './prefs'
import { useBackgroundSwatches } from './pickerSwatches'
import { useHaloStore } from './store'

// The Background row: a swatch and a HEX box, like a Figma fill. Typing a valid hex applies
// at once. The swatch opens a picker with Solid and Gradient tabs.

/** CSS for a swatch showing the background. The colors are the user's, so they sit inline. */
function swatchBackground(bg: Background): string {
  return bg.kind === 'solid'
    ? bg.color
    : `linear-gradient(in oklch ${bg.angle}deg, ${bg.from}, ${bg.to})`
}

type End = 'from' | 'to'

function BackgroundPicker({ bg }: { bg: Background }) {
  const update = useHaloStore((s) => s.update)
  const swatches = useBackgroundSwatches()
  const [end, setEnd] = useState<End>('from')
  // Switching tabs back and forth keeps what you had on the other tab.
  const lastGradient = useRef<Extract<Background, { kind: 'gradient' }> | null>(null)
  const lastSolid = useRef<string | null>(null)
  const [angleDraft, setAngleDraft] = useState<string | null>(null)

  const set = (next: Background) => update((r) => ({ ...r, background: next }))

  const toSolid = () => {
    if (bg.kind !== 'gradient') return
    lastGradient.current = bg
    set({ kind: 'solid', color: lastSolid.current ?? bg.from })
  }
  const toGradient = () => {
    if (bg.kind !== 'solid') return
    lastSolid.current = bg.color
    set(
      lastGradient.current ?? {
        kind: 'gradient',
        from: bg.color,
        // Start with a fade to the other kind of page: dark fades to light and back.
        to:
          bg.color.toUpperCase() === BRAND_BACKGROUNDS.light
            ? BRAND_BACKGROUNDS.dark
            : BRAND_BACKGROUNDS.light,
        angle: DEFAULT_GRADIENT_ANGLE,
      },
    )
  }

  const color = bg.kind === 'solid' ? bg.color : bg[end]
  const setColor = (hex: string) =>
    set(bg.kind === 'solid' ? { kind: 'solid', color: hex } : { ...bg, [end]: hex })

  return (
    <>
      <div className="ctl-picker-tabs" role="tablist" aria-label="Background type">
        {(['solid', 'gradient'] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            role="tab"
            aria-selected={bg.kind === kind}
            className="ctl-picker-tab"
            onClick={kind === 'solid' ? toSolid : toGradient}
          >
            {kind === 'solid' ? 'Solid' : 'Gradient'}
          </button>
        ))}
      </div>
      <div className="halo-row">
        <Button
          aria-label="Light background"
          onClick={() => set({ kind: 'solid', color: BRAND_BACKGROUNDS.light })}
        >
          Light
        </Button>
        <Button
          aria-label="Dark background"
          onClick={() => set({ kind: 'solid', color: BRAND_BACKGROUNDS.dark })}
        >
          Dark
        </Button>
      </div>
      {bg.kind === 'gradient' && (
        <div className="ctl-picker-stops">
          {(['from', 'to'] as const).map((which) => (
            <button
              key={which}
              type="button"
              className="ctl-swatch-button"
              aria-label={`${which === 'from' ? 'Start' : 'End'} color, ${bg[which]}`}
              aria-pressed={end === which}
              style={{ background: bg[which] }}
              onClick={() => setEnd(which)}
            />
          ))}
          <label className="ctl-rgb-channel ctl-picker-angle">
            <span className="ctl-rgb-name">Angle</span>
            <input
              type="text"
              inputMode="numeric"
              className="ctl-input ctl-rgb-input"
              aria-label="Gradient angle"
              value={angleDraft ?? String(Math.round(bg.angle))}
              onChange={(event) => {
                setAngleDraft(event.target.value)
                if (/^\s*\d{1,3}\s*$/.test(event.target.value)) {
                  set({ ...bg, angle: Math.min(360, Number(event.target.value)) })
                }
              }}
              onBlur={() => setAngleDraft(null)}
            />
            <span className="ctl-rgb-name">°</span>
          </label>
        </div>
      )}
      <PickerBody
        label={bg.kind === 'solid' ? 'Background' : end === 'from' ? 'Start' : 'End'}
        value={color}
        onChange={setColor}
        swatchGroups={swatches}
      />
    </>
  )
}

export function BackgroundField() {
  const recipe = useHaloStore((s) => s.recipe)
  const update = useHaloStore((s) => s.update)
  const remember = usePrefs((s) => s.rememberBackground)
  const bg = recipe.background
  const [draft, setDraft] = useState<string | null>(null)
  const draftInvalid = draft !== null && parseHex(draft) === null
  const before = useRef<string>('')

  const lowContrast = useMemo(
    () =>
      hasLowContrast(
        recipe.background,
        recipe.shapes.map((s) => bakeRamp(s.ramp, recipe.palette.stops)),
      ),
    [recipe.background, recipe.shapes, recipe.palette.stops],
  )

  const label = bg.kind === 'solid' ? `Background, ${bg.color}` : `Background, gradient`
  return (
    <div className="ctl-field">
      <span className="ctl-label" id="halo-background-label">
        Background
      </span>
      <div className="halo-background-row">
        <PickerPopover
          label="Background"
          swatchLabel={`${label}. Change background`}
          swatchStyle={{ background: swatchBackground(bg) }}
          triggerProps={{ 'data-testid': 'halo-background-swatch' }}
          onOpenChange={(open) => {
            if (open) before.current = JSON.stringify(recipe.background)
            else if (
              before.current !== JSON.stringify(useHaloStore.getState().recipe.background)
            ) {
              remember(backgroundColors(useHaloStore.getState().recipe.background))
            }
          }}
        >
          <BackgroundPicker bg={bg} />
        </PickerPopover>
        {bg.kind === 'solid' ? (
          <input
            type="text"
            className="ctl-input ctl-color-hex halo-background-hex"
            aria-labelledby="halo-background-label"
            data-testid="halo-background-hex"
            spellCheck={false}
            autoComplete="off"
            value={draft ?? bg.color}
            aria-invalid={draftInvalid || undefined}
            onChange={(event) => {
              setDraft(event.target.value)
              const hex = parseHex(event.target.value)
              if (hex)
                update((r) => ({ ...r, background: { kind: 'solid', color: hex } }))
            }}
            onBlur={() => {
              if (draft !== null && !draftInvalid) remember([parseHex(draft)!])
              setDraft(null)
            }}
          />
        ) : (
          <input
            type="text"
            className="ctl-input halo-background-hex"
            aria-labelledby="halo-background-label"
            data-testid="halo-background-hex"
            readOnly
            value={`Gradient, ${Math.round(bg.angle)}°`}
          />
        )}
      </div>
      {draftInvalid && (
        <p className="ctl-error" role="alert">
          Use a hex like #0B1F4B.
        </p>
      )}
      {lowContrast && (
        <p className="halo-note" role="status" data-testid="halo-background-hint">
          This background is very close to the glow colors, so the glow may fade away. Try
          a lighter or darker background.
        </p>
      )}
    </div>
  )
}
