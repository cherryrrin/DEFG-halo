// The shape of a generated brand file (/src/brands/<brand>.json).
// Those files are written by `npm run import-tokens -- <brand>` and never edited by hand.

/** A color in OKLCH. `h` is null for true greys (white, black), which have no hue. */
export interface Oklch {
  l: number
  c: number
  h: number | null
}

/** A color: the hex straight from Figma, plus the same color in OKLCH for blending. */
export interface Color {
  hex: string
  oklch: Oklch
}

/** A color that also remembers which token it came from, e.g. "red/700". */
export interface TokenColor extends Color {
  token: string
}

export interface Scale {
  /** Purpose name from the Alias collection (red = "Primary"), or null if it has none. */
  label: string | null
  /** Other Alias names pointing at the same scale (red is also "Error"). */
  alsoLabeledAs: string[]
  /** Step number (as text, "50" to "900") to color. */
  steps: Record<string, Color>
}

export type Mode = 'light' | 'dark'

export interface TextSize {
  fontSize: number
  lineHeight: number
}

/** A heading's Desktop size (from Figma) plus the font you chose for it in mapping.json. */
export interface HeadingStyle extends TextSize {
  /** Display name, e.g. "The Future". */
  fontFamily: string
  /** The Figma token name for that font, e.g. "theFuture". */
  fontFamilyToken: string
  /** e.g. "Bold". */
  fontWeight: string
}

export interface Palette {
  id: string
  name: string
  base: TokenColor
  accent: TokenColor
  highlight: TokenColor
}

export interface BrandFile {
  _generated: string
  id: string
  name: string
  fullName: string
  scales: Record<string, Scale>
  /** White, black, off-white, off-black. */
  foundation: Record<string, Color>
  /** The page color (Figma Surface/page) in each mode: Halo's canvas base color. */
  background: Record<Mode, TokenColor & { via: string }>
  /** Text colors for the "preview text on top" toggle. */
  text: Record<
    Mode,
    { heading: TokenColor & { via: string }; body: TokenColor & { via: string } }
  >
  typography: {
    fontFamilies: Record<string, string>
    fontWeights: Record<string, string>
    /** Desktop sizes only, in pixels. */
    headings: Record<string, HeadingStyle>
    paragraphs: Record<string, TextSize>
  }
  palettes: Palette[]
}
