import { brands, defaultBrandId } from '../brands'
import type { SwatchGroup } from './controls'
import { usePrefs } from './prefs'
import { useHaloStore } from './store'

const brand = brands[defaultBrandId]

/** The brand's four foundation colors, from the Figma export. */
const FOUNDATIONS: SwatchGroup = {
  id: 'foundations',
  label: 'Brand foundations',
  colors: [
    { name: 'White', hex: brand.foundation['white'].hex },
    { name: 'Off-white', hex: brand.foundation['off-white'].hex },
    { name: 'Off-black', hex: brand.foundation['off-black'].hex },
    { name: 'Black', hex: brand.foundation['black'].hex },
  ],
}

/** Swatches under every color picker: the current palette and the brand foundations. */
export function usePaletteSwatches(): SwatchGroup[] {
  const stops = useHaloStore((s) => s.recipe.palette.stops)
  return [
    {
      id: 'palette',
      label: 'Palette',
      colors: stops.map((hex, i) => ({ hex, name: `Color ${i + 1}` })),
    },
    FOUNDATIONS,
  ]
}

/** The background picker adds the last backgrounds used. */
export function useBackgroundSwatches(): SwatchGroup[] {
  const recent = usePrefs((s) => s.recentBackgrounds)
  return [
    ...usePaletteSwatches(),
    {
      id: 'recent',
      label: 'Recent',
      colors: recent.map((hex) => ({ hex, name: 'Recent background' })),
      empty: 'Backgrounds you use show up here.',
    },
  ]
}
