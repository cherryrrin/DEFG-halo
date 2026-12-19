import * as RadixSlider from '@radix-ui/react-slider'
import { useId } from 'react'
import { beginAdjusting } from '../prefs'

export interface SliderProps {
  label: string
  value: number
  onChange: (value: number) => void
  min: number
  max: number
  step?: number
  disabled?: boolean
  /** How to show the number next to the label. Defaults to the step's decimal places. */
  format?: (value: number) => string
}

function decimalsOf(step: number): number {
  const text = String(step)
  return text.includes('.') ? text.split('.')[1].length : 0
}

export function Slider({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  disabled,
  format,
}: SliderProps) {
  const labelId = useId()
  const shown = format ? format(value) : value.toFixed(decimalsOf(step))
  return (
    <div className="ctl-field">
      <div className="ctl-row">
        <span className="ctl-label" id={labelId}>
          {label}
        </span>
        <output className="ctl-value" aria-labelledby={labelId}>
          {shown}
        </output>
      </div>
      <RadixSlider.Root
        className="ctl-slider"
        value={[value]}
        onValueChange={([next]) => onChange(next)}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onPointerDown={beginAdjusting}
      >
        <RadixSlider.Track className="ctl-slider-track">
          <RadixSlider.Range className="ctl-slider-range" />
        </RadixSlider.Track>
        <RadixSlider.Thumb className="ctl-slider-thumb" aria-labelledby={labelId} />
      </RadixSlider.Root>
    </div>
  )
}
