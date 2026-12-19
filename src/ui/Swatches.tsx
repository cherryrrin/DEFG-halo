import { brands, defaultBrandId } from '../brands'
import type { BrandFile } from '../brands'
import type { Color, Mode } from '../brands/types'
import './swatches.css'

// A check page for the imported brand colors: open /#/swatches.

/** Dark text on pale swatches, white text on dark ones (both from the brand's foundation colors). */
function inkFor(color: Color): string {
  const { foundation } = brands[defaultBrandId]
  return color.oklch.l > 0.68 ? foundation['off-black'].hex : foundation.white.hex
}

// Figma names the weights; CSS needs numbers.
const WEIGHTS: Record<string, number> = { Light: 300, Regular: 400, Bold: 700 }

function Chip({ color, name, testId }: { color: Color; name: string; testId?: string }) {
  return (
    <div
      className="chip"
      data-testid={testId}
      style={{ background: color.hex, color: inkFor(color) }}
    >
      <strong>{name}</strong>
      <span>{color.hex}</span>
    </div>
  )
}

function ModePreview({ brand, mode }: { brand: BrandFile; mode: Mode }) {
  const { headings, paragraphs } = brand.typography
  const family = (name: string) => `'${name}', system-ui, sans-serif`
  const h2 = headings.h2
  const h6 = headings.h6
  return (
    <div
      className="panel"
      style={{
        background: brand.background[mode].hex,
        fontFamily: family(h2.fontFamily),
      }}
      data-testid={`preview-${mode}`}
    >
      <p className="panel-label" style={{ color: brand.text[mode].body.hex }}>
        {mode} · page {brand.background[mode].hex}
      </p>
      <p
        style={{
          color: brand.text[mode].heading.hex,
          fontSize: h2.fontSize,
          lineHeight: `${h2.lineHeight}px`,
          fontWeight: WEIGHTS[h2.fontWeight],
          margin: '0 0 8px',
        }}
        data-testid={`preview-${mode}-h2`}
      >
        Heading text {brand.text[mode].heading.hex}
      </p>
      <p
        style={{
          color: brand.text[mode].heading.hex,
          fontFamily: family(h6.fontFamily),
          fontSize: h6.fontSize,
          lineHeight: `${h6.lineHeight}px`,
          fontWeight: WEIGHTS[h6.fontWeight],
          margin: '0 0 8px',
        }}
        data-testid={`preview-${mode}-h6`}
      >
        H6 · {h6.fontFamily}
      </p>
      <p
        style={{
          color: brand.text[mode].body.hex,
          fontSize: paragraphs.md.fontSize,
          lineHeight: `${paragraphs.md.lineHeight}px`,
          margin: 0,
        }}
      >
        Body text {brand.text[mode].body.hex}. Designed for good.
      </p>
    </div>
  )
}

export function Swatches() {
  const brand = brands[defaultBrandId]
  if (!brand) return <main className="swatches">No brand file found in /src/brands.</main>

  return (
    <main className="swatches" data-testid="swatches">
      <header>
        <h1>
          {brand.name} <small>{brand.fullName}</small>
        </h1>
        <p>
          Imported from Figma tokens. Page text uses the interface theme; the swatches and
          the two sample panels use the brand file.
        </p>
      </header>

      <section>
        <h2>Color scales</h2>
        {Object.entries(brand.scales).map(([id, scale]) => (
          <div className="scale" key={id} data-testid={`scale-${id}`}>
            <h3>
              {id}{' '}
              <span>
                {scale.label ?? 'no purpose label'}
                {scale.alsoLabeledAs.length > 0 &&
                  ` · also ${scale.alsoLabeledAs.join(', ')}`}
              </span>
            </h3>
            <div className="row">
              {Object.entries(scale.steps).map(([step, color]) => (
                <Chip key={step} color={color} name={step} testId="swatch" />
              ))}
            </div>
          </div>
        ))}
      </section>

      <section>
        <h2>Foundation</h2>
        <div className="row">
          {Object.entries(brand.foundation).map(([name, color]) => (
            <Chip key={name} color={color} name={name} testId="foundation-swatch" />
          ))}
        </div>
      </section>

      <section>
        <h2>Base color and text</h2>
        <div className="pair">
          <ModePreview brand={brand} mode="light" />
          <ModePreview brand={brand} mode="dark" />
        </div>
      </section>

      <section>
        <h2>Starter palettes</h2>
        <p>
          Each strip blends base, accent and highlight in OKLCH, shown on both base
          colors.
        </p>
        {brand.palettes.map((palette) => (
          <div className="scale" key={palette.id} data-testid={`palette-${palette.id}`}>
            <h3>
              {palette.name}{' '}
              <span>
                {palette.base.token} / {palette.accent.token} / {palette.highlight.token}
              </span>
            </h3>
            <div className="pair">
              {(['light', 'dark'] as const).map((mode) => (
                <div
                  className="panel"
                  key={mode}
                  style={{ background: brand.background[mode].hex }}
                >
                  <div className="row">
                    <Chip color={palette.base} name="base" />
                    <Chip color={palette.accent} name="accent" />
                    <Chip color={palette.highlight} name="highlight" />
                  </div>
                  <div
                    className="strip"
                    style={{
                      background: `linear-gradient(in oklch to right, ${palette.base.hex}, ${palette.accent.hex}, ${palette.highlight.hex}, ${brand.background[mode].hex})`,
                    }}
                  />
                </div>
              ))}
            </div>
          </div>
        ))}
      </section>
    </main>
  )
}
