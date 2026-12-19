import { useRef, useState, type DragEvent } from 'react'
import { MAX_STOPS } from '../engine/color'
import { colorsForMode, groupColors, modesOf, uniqueHexes } from '../engine/import'
import { autoPalette } from '../engine/import/roles'
import { Button, Section, Select } from './controls'
import { useImportStore } from './importStore'
import { useHaloStore } from './store'

const ACCEPT = '.jpg,.jpeg,.png,.webp,.zip,.json,.css,.svg'

/** Bring colors in from pictures, token files, CSS, SVG or a pasted list. All in the browser. */
export function ImportSection() {
  const s = useImportStore()
  const canvasBase = useHaloStore((state) => state.recipe.canvasBase)
  const { applyStops, setNotice } = useHaloStore.getState()
  const fileInput = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [pasted, setPasted] = useState('')

  const modes = modesOf(s.imported)
  const inView = colorsForMode(s.imported, s.mode)
  const groups = groupColors(inView, s.groupBy)
  const hasPaths = inView.some((c) => c.path.length > 1)
  const candidates = s.selected.length > 0 ? s.selected : uniqueHexes(inView)

  const onDrop = (event: DragEvent) => {
    event.preventDefault()
    setDragging(false)
    void s.addFiles([...event.dataTransfer.files])
  }

  const autoApply = () => {
    const { stops, roles } = autoPalette(candidates, canvasBase)
    if (stops.length < 2) {
      s.setMessage('I need at least two different colors to build a gradient.')
      return
    }
    applyStops(stops, 'Imported')
    const names = [
      roles.base && `base ${roles.base}`,
      roles.accent && `accent ${roles.accent}`,
      roles.highlight && `highlight ${roles.highlight}`,
    ].filter(Boolean)
    setNotice(null)
    s.setMessage(`Applied: ${names.join(', ')}. Adjust them under Color.`)
  }

  const useInOrder = () => {
    if (s.selected.length < 2) {
      s.setMessage('Switch on at least two colors first.')
      return
    }
    applyStops(s.selected.slice(0, MAX_STOPS), 'Imported')
    s.setMessage(
      `Applied ${Math.min(MAX_STOPS, s.selected.length)} colors in your order.${s.selected.length > MAX_STOPS ? ` A gradient holds up to ${MAX_STOPS}, so the rest were left out.` : ''}`,
    )
  }

  return (
    <Section title="Import colors">
      <div
        className={`halo-drop${dragging ? ' halo-drop-active' : ''}`}
        data-testid="halo-dropzone"
        onDragOver={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <p className="halo-note">
          Drop a picture, a token file (.zip, .json), .css or .svg here. Nothing leaves
          your browser.
        </p>
        <Button disabled={s.busy} onClick={() => fileInput.current?.click()}>
          Choose files
        </Button>
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          accept={ACCEPT}
          aria-label="Color files"
          onChange={(event) => {
            void s.addFiles([...(event.target.files ?? [])])
            event.target.value = ''
          }}
        />
      </div>
      <textarea
        className="halo-paste"
        aria-label="Paste HEX colors"
        placeholder="#F6333F, #941F26, FBADB2"
        rows={2}
        value={pasted}
        onChange={(event) => setPasted(event.target.value)}
      />
      <Button
        onClick={() => {
          s.addPasted(pasted)
          setPasted('')
        }}
      >
        Add pasted colors
      </Button>

      {s.message && (
        <p className="halo-note" role="status" data-testid="halo-import-message">
          {s.message}
        </p>
      )}

      {s.imported.colors.length > 0 && (
        <>
          {modes.length > 1 && (
            <Select
              label="Mode"
              value={s.mode ?? modes[0]}
              onChange={s.setMode}
              options={modes.map((m) => ({ value: m, label: m }))}
            />
          )}
          {hasPaths && (
            <Select
              label="Group by"
              value={s.groupBy}
              onChange={(v) => s.setGroupBy(v as 'scale' | 'name')}
              options={[
                { value: 'scale', label: 'Scale' },
                { value: 'name', label: 'Token name' },
              ]}
            />
          )}
          <div className="halo-swatch-groups" data-testid="halo-import-swatches">
            {groups.map((group) => (
              <div key={group.name} className="halo-swatch-group">
                <div className="halo-swatch-title">{group.name}</div>
                <div className="halo-swatches">
                  {group.colors.map((color, i) => {
                    const on = s.selected.includes(color.hex)
                    const label = color.path.length ? color.path.join('/') : color.hex
                    return (
                      <button
                        key={`${color.hex}-${i}`}
                        type="button"
                        className="halo-chip"
                        aria-pressed={on}
                        aria-label={`${label} ${color.hex}`}
                        title={`${label} ${color.hex}`}
                        style={{ background: color.hex }}
                        onClick={() => s.toggle(color.hex)}
                      />
                    )
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="halo-row">
            <Button onClick={s.selectAll}>Switch all on</Button>
            <Button onClick={() => useImportStore.setState({ selected: [] })}>
              Switch all off
            </Button>
          </div>

          <div className="halo-swatch-title">Your colors ({s.selected.length})</div>
          <ol className="halo-picked" data-testid="halo-picked">
            {s.selected.map((hex, i) => (
              <li key={hex} className="halo-picked-row">
                <span className="halo-picked-swatch" style={{ background: hex }} />
                <span className="halo-picked-hex">{hex}</span>
                <button
                  type="button"
                  className="halo-icon-button"
                  aria-label={`Move ${hex} earlier`}
                  disabled={i === 0}
                  onClick={() => s.move(hex, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="halo-icon-button"
                  aria-label={`Move ${hex} later`}
                  disabled={i === s.selected.length - 1}
                  onClick={() => s.move(hex, 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="halo-icon-button"
                  aria-label={`Switch ${hex} off`}
                  onClick={() => s.toggle(hex)}
                >
                  ×
                </button>
              </li>
            ))}
          </ol>

          <Button variant="primary" onClick={autoApply}>
            Auto-apply
          </Button>
          <p className="halo-note">
            Auto-apply picks base, accent and highlight from{' '}
            {s.selected.length > 0 ? 'your colors' : 'all the colors above'}.
          </p>
          <div className="halo-row">
            <Button onClick={useInOrder}>Use in this order</Button>
            <Button onClick={s.clear}>Clear</Button>
          </div>
        </>
      )}
    </Section>
  )
}
