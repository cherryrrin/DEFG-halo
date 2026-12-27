import * as Popover from '@radix-ui/react-popover'
import {
  useCallback,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'
import {
  hexToRgb,
  hslToRgb,
  hsvToRgb,
  parseChannel,
  parseHex,
  parseNumber,
  rgbToHex,
  rgbToHsl,
  rgbToHsv,
} from './colorInput'
import type { ColorFormat, Hsv, Rgb } from './colorInput'
import { usePortalContainer } from './PortalContext'
import { Select } from './Select'

/** A named set of ready-made colors shown under the picker ("Palette", "Brand foundations" ...). */
export interface SwatchGroup {
  id: string
  label: string
  colors: { hex: string; name: string }[]
  /** Shown when the group has no colors yet. */
  empty?: string
}

export interface ColorPickerProps {
  /** What this color is called, e.g. "Color 2". */
  label: string
  /** The color as hex, e.g. "#F6333F". */
  value: string
  onChange: (hex: string) => void
  disabled?: boolean
  /** Ready-made colors to pick from, under a dropdown. Leave out for none. */
  swatchGroups?: SwatchGroup[]
  /** Extra buttons at the bottom of the picker (move, remove ...). */
  children?: ReactNode
  /** Controlled open state (tests and drag handling); normally leave out. */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** Wrapper props for the swatch button (the sortable row puts its drag handle here). */
  triggerProps?: Record<string, unknown>
}

const hexOf = (hsv: Hsv) => rgbToHex(hsvToRgb(hsv))

/** The hue strip's colors, as hex so no raw color functions sit in the styles. */
const HUE_STRIP = `linear-gradient(to right, ${[0, 60, 120, 180, 240, 300, 360]
  .map((h) => hexOf({ h, s: 1, v: 1 }))
  .join(', ')})`

/** White fades in from the left, black from the bottom: saturation and brightness. */
const SQUARE_OVERLAYS =
  'linear-gradient(to top, #000000, transparent), linear-gradient(to right, #FFFFFF, transparent)'

const FORMATS = [
  { value: 'hex', label: 'Hex' },
  { value: 'rgb', label: 'RGB' },
  { value: 'hsl', label: 'HSL' },
]

interface Channel {
  name: string
  short: string
  value: number
  /** Turns typed text into the new color, or null if the text isn't valid. */
  apply: (text: string, current: Rgb) => Rgb | null
}

function channelsOf(format: 'rgb' | 'hsl', rgb: Rgb): Channel[] {
  if (format === 'rgb') {
    return ['red', 'green', 'blue'].map((name, i) => ({
      name,
      short: name[0].toUpperCase(),
      value: rgb[i],
      apply: (text, current) => {
        const n = parseChannel(text)
        if (n === null) return null
        const next = [...current] as Rgb
        next[i] = n
        return next
      },
    }))
  }
  const hsl = rgbToHsl(rgb)
  const parts: [string, string, number, number][] = [
    ['hue', 'H', hsl.h, 360],
    ['saturation', 'S', hsl.s, 100],
    ['lightness', 'L', hsl.l, 100],
  ]
  return parts.map(([name, short, value, max], i) => ({
    name,
    short,
    value: Math.round(value),
    apply: (text, current) => {
      const n = parseNumber(text, 0, max)
      if (n === null) return null
      const now = rgbToHsl(current)
      const next = [now.h, now.s, now.l]
      next[i] = n
      return hslToRgb({ h: next[0], s: next[1], l: next[2] })
    },
  }))
}

type EyeDropperWindow = Window & {
  EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> }
}

/**
 * The picker's controls, without the popover around them: a saturation/brightness square,
 * a hue strip, a Hex / RGB / HSL field, an eyedropper (only where the browser has one) and
 * a swatch area. Screen colors only, never CMYK.
 */
export function PickerBody({
  label,
  value,
  onChange,
  swatchGroups = [],
}: Pick<ColorPickerProps, 'label' | 'value' | 'onChange' | 'swatchGroups'>) {
  const messageId = useId()
  // The square and strip keep their own hue and saturation, so dragging through gray or
  // black doesn't lose the hue. When the color changes from outside, we follow it.
  const [hsv, setHsv] = useState<Hsv>(() => rgbToHsv(hexToRgb(value)))
  const shown = hexOf(hsv) === value.toUpperCase() ? hsv : rgbToHsv(hexToRgb(value))
  const [format, setFormat] = useState<ColorFormat>('hex')
  const [hexDraft, setHexDraft] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<(string | null)[]>([null, null, null])
  const [groupId, setGroupId] = useState<string | null>(null)
  const square = useRef<HTMLDivElement>(null)
  const rgb = hexToRgb(value)

  const group = swatchGroups.find((g) => g.id === groupId) ?? swatchGroups[0]
  const channels = format === 'hex' ? [] : channelsOf(format, rgb)

  const hexInvalid = hexDraft !== null && parseHex(hexDraft) === null
  const channelInvalid = drafts.some(
    (d, i) => d !== null && channels[i]?.apply(d, rgb) === null,
  )
  const invalid = hexInvalid || channelInvalid

  const clearDrafts = () => {
    setHexDraft(null)
    setDrafts([null, null, null])
  }
  const pick = (next: Hsv) => {
    setHsv(next)
    clearDrafts()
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
    setDrafts((all) => all.map((d, i) => (i === index ? text : d)))
    const next = channels[index].apply(text, rgb)
    if (next) onChange(rgbToHex(next))
  }

  const canEyedrop = typeof window !== 'undefined' && 'EyeDropper' in window
  const eyedrop = async () => {
    const Dropper = (window as EyeDropperWindow).EyeDropper
    if (!Dropper) return
    try {
      const { sRGBHex } = await new Dropper().open()
      const hex = parseHex(sRGBHex)
      if (hex) onChange(hex)
    } catch {
      // Cancelled with Escape: nothing to do.
    }
  }

  return (
    <>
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
          if (event.currentTarget.hasPointerCapture(event.pointerId)) fromPointer(event)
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
        style={{ backgroundImage: HUE_STRIP }}
        onChange={(event) => pick({ ...shown, h: Number(event.target.value) })}
      />
      <div className="ctl-picker-formatrow">
        <div className="ctl-picker-format">
          <Select
            label={`${label} format`}
            hideLabel
            value={format}
            onChange={(f) => {
              setFormat(f as ColorFormat)
              clearDrafts()
            }}
            options={FORMATS}
          />
        </div>
        {canEyedrop && (
          <button
            type="button"
            className="ctl-picker-eyedropper"
            aria-label="Pick a color from the screen"
            title="Pick a color from the screen"
            onClick={eyedrop}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="m10.5 2.5 3 3-1.2 1.2-.8-.8L6 12.4 3.6 13l.6-2.4L9.6 5.2l-.8-.8 1.7-1.9Z"
                stroke="currentColor"
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        )}
      </div>
      <div className="ctl-picker-fields" data-format={format}>
        {format === 'hex' ? (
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
        ) : (
          channels.map((channel, index) => (
            <label key={channel.name} className="ctl-rgb-channel">
              <span className="ctl-rgb-name">{channel.short}</span>
              <input
                type="text"
                inputMode="numeric"
                className="ctl-input ctl-rgb-input"
                aria-label={`${label} ${channel.name}`}
                value={drafts[index] ?? String(channel.value)}
                aria-invalid={
                  (drafts[index] !== null &&
                    channel.apply(drafts[index], rgb) === null) ||
                  undefined
                }
                aria-describedby={invalid ? messageId : undefined}
                onChange={(event) => setChannel(index, event.target.value)}
                onBlur={() =>
                  setDrafts((all) => all.map((d, i) => (i === index ? null : d)))
                }
              />
            </label>
          ))
        )}
      </div>
      {invalid && (
        <p className="ctl-error" id={messageId} role="alert">
          {format === 'hex'
            ? 'Use a hex like #F6333F.'
            : format === 'rgb'
              ? 'Use whole numbers from 0 to 255.'
              : 'Use whole numbers: hue 0 to 360, saturation and lightness 0 to 100.'}
        </p>
      )}
      {group && (
        <div className="ctl-picker-swatches">
          {swatchGroups.length > 1 && (
            <Select
              label={`${label} swatches`}
              hideLabel
              value={group.id}
              onChange={setGroupId}
              options={swatchGroups.map((g) => ({ value: g.id, label: g.label }))}
            />
          )}
          {group.colors.length === 0 ? (
            <p className="ctl-picker-empty">{group.empty ?? 'No colors yet.'}</p>
          ) : (
            <div className="ctl-picker-swatchgrid" data-testid="ctl-picker-swatches">
              {group.colors.map((c, i) => (
                <button
                  key={`${c.hex}-${i}`}
                  type="button"
                  className="ctl-swatch-button"
                  aria-label={`${c.name}, ${c.hex}`}
                  title={c.name}
                  aria-pressed={c.hex.toUpperCase() === value.toUpperCase()}
                  style={{ background: c.hex }}
                  onClick={() => onChange(c.hex)}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </>
  )
}

/** The panel or sheet a picker belongs to: its popover stays inside this box. */
const BOUNDS = '.halo-panel, .halo-sheet-body'

interface PickerPopoverProps {
  label: string
  open?: boolean
  onOpenChange?: (open: boolean) => void
  disabled?: boolean
  /** The swatch button's look. */
  swatchStyle: CSSProperties
  swatchLabel: string
  triggerProps?: Record<string, unknown>
  children: ReactNode
}

/**
 * A swatch button that opens a popover. The popover is as wide as the panel (or the bottom
 * sheet) the swatch sits in and never leaves it, so it can't cover the canvas.
 */
export function PickerPopover({
  label,
  open,
  onOpenChange,
  disabled,
  swatchStyle,
  swatchLabel,
  triggerProps,
  children,
}: PickerPopoverProps) {
  const container = usePortalContainer()
  const trigger = useRef<HTMLButtonElement | null>(null)
  const [bounds, setBounds] = useState<Element | null>(null)
  const setTrigger = useCallback((el: HTMLButtonElement | null) => {
    trigger.current = el
    setBounds(el ? el.closest(BOUNDS) : null)
  }, [])
  // Anchor the popover to a box as wide as the panel (a little inset) and as tall as the
  // swatch, so it opens right under the swatch but lines up with the panel's edges.
  const anchor = useRef({
    getBoundingClientRect: () => {
      const t = trigger.current?.getBoundingClientRect()
      if (!t) return new DOMRect()
      const b = trigger.current?.closest(BOUNDS)?.getBoundingClientRect()
      if (!b) return t
      const inset = 12
      return new DOMRect(
        b.left + inset,
        t.top,
        Math.max(0, b.width - 2 * inset),
        t.height,
      )
    },
  })
  // Opening scrolls the swatch to the top of the panel or sheet, so the picker gets the
  // room below it instead of squeezing into whatever space was left.
  const handleOpenChange = (next: boolean) => {
    const box = trigger.current?.closest(BOUNDS)
    if (next && trigger.current && box) {
      const gap =
        trigger.current.getBoundingClientRect().top - box.getBoundingClientRect().top
      // The tablet drawer has a floating Close button in its top corner: leave room for it.
      box.scrollTop += gap - (box.getAttribute('data-mode') === 'drawer' ? 64 : 8)
    }
    onOpenChange?.(next)
  }
  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <Popover.Anchor virtualRef={anchor} />
      <Popover.Trigger asChild>
        <button
          ref={setTrigger}
          type="button"
          className="ctl-swatch-button"
          aria-label={swatchLabel}
          disabled={disabled}
          style={swatchStyle}
          {...triggerProps}
        />
      </Popover.Trigger>
      <Popover.Portal container={container}>
        <Popover.Content
          className="ctl-picker"
          side="bottom"
          align="start"
          sideOffset={8}
          collisionPadding={8}
          collisionBoundary={bounds ?? undefined}
          aria-label={`${label} color picker`}
        >
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

/**
 * A color swatch that opens a picker (see PickerBody). The picker lives in a popover, so the
 * panel shows only the swatch.
 */
export function ColorPicker({
  label,
  value,
  onChange,
  disabled,
  swatchGroups,
  children,
  open,
  onOpenChange,
  triggerProps,
}: ColorPickerProps) {
  return (
    <PickerPopover
      label={label}
      open={open}
      onOpenChange={onOpenChange}
      disabled={disabled}
      swatchStyle={{ background: value }}
      swatchLabel={`${label}, ${value}. Change color`}
      triggerProps={triggerProps}
    >
      <PickerBody
        label={label}
        value={value}
        onChange={onChange}
        swatchGroups={swatchGroups}
      />
      {children && <div className="ctl-picker-footer">{children}</div>}
    </PickerPopover>
  )
}
