import * as Popover from '@radix-ui/react-popover'
import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'
import {
  hexToRgb,
  hsvToRgb,
  parseChannel,
  parseHex,
  rgbToHex,
  rgbToHsv,
} from './colorInput'
import type { Hsv, Rgb } from './colorInput'
import { usePortalContainer } from './PortalContext'

export interface ColorPickerProps {
  /** What this color is called, e.g. "Color 2". */
  label: string
  /** The color as hex, e.g. "#F6333F". */
  value: string
  onChange: (hex: string) => void
  disabled?: boolean
  /** Extra buttons at the bottom of the picker (move, remove ...). */
  children?: ReactNode
  /** Controlled open state (tests and drag handling); normally leave out. */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** Wrapper props for the swatch button (the sortable row puts its drag handle here). */
  triggerProps?: Record<string, unknown>
}

const CHANNELS = ['R', 'G', 'B'] as const
const CHANNEL_NAMES = ['red', 'green', 'blue']

const hexOf = (hsv: Hsv) => rgbToHex(hsvToRgb(hsv))

/** The hue strip's colors, as hex so no raw color functions sit in the styles. */
const HUE_STRIP = `linear-gradient(to right, ${[0, 60, 120, 180, 240, 300, 360]
  .map((h) => hexOf({ h, s: 1, v: 1 }))
  .join(', ')})`

/** White fades in from the left, black from the bottom: saturation and brightness. */
const SQUARE_OVERLAYS =
  'linear-gradient(to top, #000000, transparent), linear-gradient(to right, #FFFFFF, transparent)'

/**
 * A color swatch that opens a picker: a saturation/brightness square, a hue strip, and
 * HEX and RGB boxes. Screen colors only, never CMYK. The picker lives in a popover, so the
 * panel shows only the swatch.
 */
export function ColorPicker({
  label,
  value,
  onChange,
  disabled,
  children,
  open,
  onOpenChange,
  triggerProps,
}: ColorPickerProps) {
  const container = usePortalContainer()
  const messageId = useId()
  // The square and strip keep their own hue and saturation, so dragging through gray or
  // black doesn't lose the hue. When the color changes from outside, we follow it.
  const [hsv, setHsv] = useState<Hsv>(() => rgbToHsv(hexToRgb(value)))
  const shown = hexOf(hsv) === value.toUpperCase() ? hsv : rgbToHsv(hexToRgb(value))
  const [hexDraft, setHexDraft] = useState<string | null>(null)
  const [channelDrafts, setChannelDrafts] = useState<(string | null)[]>([
    null,
    null,
    null,
  ])
  const square = useRef<HTMLDivElement>(null)
  const rgb = hexToRgb(value)

  const hexInvalid = hexDraft !== null && parseHex(hexDraft) === null
  const channelInvalid = channelDrafts.some((d) => d !== null && parseChannel(d) === null)
  const invalid = hexInvalid || channelInvalid

  const pick = (next: Hsv) => {
    setHsv(next)
    setHexDraft(null)
    setChannelDrafts([null, null, null])
    onChange(hexOf(next))
  }

  const fromPointer = (event: PointerEvent<HTMLDivElement>) => {
    const box = square.current!.getBoundingClientRect()
    const s = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width))
    const v = 1 - Math.min(1, Math.max(0, (event.clientY - box.top) / box.height))
    pick({ h: shown.h, s, v })
  }
  const onSquareKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 0.1 : 0.02
    const move: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    }
    const d = move[event.key]
    if (!d) return
    event.preventDefault()
    pick({
      h: shown.h,
      s: Math.min(1, Math.max(0, shown.s + d[0])),
      v: Math.min(1, Math.max(0, shown.v + d[1])),
    })
  }

  const setChannel = (index: number, text: string) => {
    setChannelDrafts((drafts) => drafts.map((d, i) => (i === index ? text : d)))
    const channel = parseChannel(text)
    if (channel === null) return
    const next = [...rgb] as Rgb
    next[index] = channel
    onChange(rgbToHex(next))
  }

  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="ctl-swatch-button"
          aria-label={`${label}, ${value}. Change color`}
          disabled={disabled}
          style={{ background: value }}
          {...triggerProps}
        />
      </Popover.Trigger>
      <Popover.Portal container={container}>
        <Popover.Content
          className="ctl-picker"
          sideOffset={8}
          collisionPadding={8}
          aria-label={`${label} color picker`}
        >
          <div
            ref={square}
            className="ctl-picker-square"
            role="application"
            aria-roledescription="2D slider"
            aria-label={`${label} saturation and brightness`}
            tabIndex={0}
            style={{
              backgroundColor: hexOf({ h: shown.h, s: 1, v: 1 }),
              backgroundImage: SQUARE_OVERLAYS,
            }}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId)
              fromPointer(event)
            }}
            onPointerMove={(event) => {
              if (event.currentTarget.hasPointerCapture(event.pointerId))
                fromPointer(event)
            }}
            onKeyDown={onSquareKey}
          >
            <span
              className="ctl-picker-knob"
              style={{ left: `${shown.s * 100}%`, top: `${(1 - shown.v) * 100}%` }}
            />
          </div>
          <input
            type="range"
            className="ctl-picker-hue"
            aria-label={`${label} hue`}
            min={0}
            max={360}
            step={1}
            value={Math.round(shown.h)}
            style={{ background: HUE_STRIP }}
            onChange={(event) => pick({ ...shown, h: Number(event.target.value) })}
          />
          <div className="ctl-picker-fields">
            <label className="ctl-rgb-channel ctl-picker-hexbox">
              <span className="ctl-rgb-name">HEX</span>
              <input
                type="text"
                className="ctl-input ctl-color-hex"
                aria-label={`${label} hex`}
                spellCheck={false}
                autoComplete="off"
                value={hexDraft ?? value}
                aria-invalid={hexInvalid || undefined}
                aria-describedby={invalid ? messageId : undefined}
                onChange={(event) => {
                  setHexDraft(event.target.value)
                  const hex = parseHex(event.target.value)
                  if (hex) onChange(hex)
                }}
                onBlur={() => setHexDraft(null)}
              />
            </label>
            {CHANNELS.map((name, index) => (
              <label key={name} className="ctl-rgb-channel">
                <span className="ctl-rgb-name">{name}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  className="ctl-input ctl-rgb-input"
                  aria-label={`${label} ${CHANNEL_NAMES[index]}`}
                  value={channelDrafts[index] ?? String(rgb[index])}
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
          {children && <div className="ctl-picker-footer">{children}</div>}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
