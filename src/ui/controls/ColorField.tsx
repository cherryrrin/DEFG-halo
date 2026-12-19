import * as Label from '@radix-ui/react-label'
import { useId, useState } from 'react'
import { hexToRgb, parseChannel, parseHex, rgbToHex } from './colorInput'
import type { Rgb } from './colorInput'

export interface ColorFieldProps {
  label: string
  /** The color as hex, e.g. "#F6333F". */
  value: string
  onChange: (hex: string) => void
  disabled?: boolean
}

const CHANNELS = ['R', 'G', 'B'] as const

/** A color swatch (opens the system picker) plus HEX and RGB boxes. Never CMYK. */
export function ColorField({ label, value, onChange, disabled }: ColorFieldProps) {
  const id = useId()
  const messageId = useId()
  // While typing we show what was typed; when a box loses focus it shows the real value.
  const [hexDraft, setHexDraft] = useState<string | null>(null)
  const [channelDrafts, setChannelDrafts] = useState<(string | null)[]>([
    null,
    null,
    null,
  ])
  const rgb = hexToRgb(value)

  const hexInvalid = hexDraft !== null && parseHex(hexDraft) === null
  const channelInvalid = channelDrafts.some((d) => d !== null && parseChannel(d) === null)
  const invalid = hexInvalid || channelInvalid

  const setChannel = (index: number, text: string) => {
    setChannelDrafts((drafts) => drafts.map((d, i) => (i === index ? text : d)))
    const channel = parseChannel(text)
    if (channel === null) return
    const next = [...rgb] as Rgb
    next[index] = channel
    onChange(rgbToHex(next))
  }

  return (
    <div className="ctl-field" role="group" aria-label={label}>
      <Label.Root className="ctl-label" htmlFor={id}>
        {label}
      </Label.Root>
      <div className="ctl-color">
        <input
          type="color"
          className="ctl-color-swatch"
          aria-label={`${label} swatch`}
          value={value.toLowerCase()}
          disabled={disabled}
          onChange={(event) => {
            setHexDraft(null)
            setChannelDrafts([null, null, null])
            onChange(event.target.value.toUpperCase())
          }}
        />
        <input
          id={id}
          type="text"
          className="ctl-input ctl-color-hex"
          aria-label={`${label} hex`}
          spellCheck={false}
          autoComplete="off"
          value={hexDraft ?? value}
          disabled={disabled}
          aria-invalid={hexInvalid || undefined}
          aria-describedby={invalid ? messageId : undefined}
          onChange={(event) => {
            setHexDraft(event.target.value)
            const hex = parseHex(event.target.value)
            if (hex) onChange(hex)
          }}
          onBlur={() => setHexDraft(null)}
        />
      </div>
      <div className="ctl-rgb">
        {CHANNELS.map((name, index) => (
          <label key={name} className="ctl-rgb-channel">
            <span className="ctl-rgb-name">{name}</span>
            <input
              type="text"
              inputMode="numeric"
              className="ctl-input ctl-rgb-input"
              aria-label={`${label} ${name === 'R' ? 'red' : name === 'G' ? 'green' : 'blue'}`}
              value={channelDrafts[index] ?? String(rgb[index])}
              disabled={disabled}
              aria-invalid={
                (channelDrafts[index] !== null &&
                  parseChannel(channelDrafts[index]) === null) ||
                undefined
              }
              aria-describedby={invalid ? messageId : undefined}
              onChange={(event) => setChannel(index, event.target.value)}
              onBlur={() =>
                setChannelDrafts((drafts) =>
                  drafts.map((d, i) => (i === index ? null : d)),
                )
              }
            />
          </label>
        ))}
      </div>
      {invalid && (
        <p className="ctl-error" id={messageId} role="alert">
          Use a hex like #F6333F, or whole numbers from 0 to 255.
        </p>
      )}
    </div>
  )
}
