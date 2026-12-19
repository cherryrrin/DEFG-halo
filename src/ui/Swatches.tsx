import { brands, defaultBrandId } from '../brands'
import type { BrandFile } from '../brands'
import type { Color, Mode } from '../brands/types'
import './swatches.css'

// A check page for the imported brand colors: open /#/swatches.

/** Dark text on pale swatches, white text on dark ones. */
function inkFor(color: Color): string {
  return color.oklch.l > 0.68 ? '#111111' : '#FFFFFF'
}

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
  const { fontFamilies, headings, paragraphs } = brand.typography
  const family = `'${Object.values(fontFamilies)[0]}', system-ui, sans-serif`
  return (
    <div
      className="panel"
      style={{ background: brand.background[mode].hex, fontFamily: family }}
      data-testid={`preview-${mode}`}
    >
      <p className="panel-label" style={{ color: brand.text[mode].body.hex }}>
        {mode} · page {brand.background[mode].hex}
      </p>
      <p
        style={{
          color: brand.text[mode].heading.hex,
          fontSize: headings.h2.fontSize,
          lineHeight: `${headings.h2.lineHeight}px`,
          fontWeight: 700,
          margin: '0 0 8px',
        }}
      >
        Heading text {brand.text[mode].heading.hex}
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
          Imported from Figma tokens. Fonts are not bundled: text uses The Future if it is
          installed on this computer, otherwise the system font.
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
