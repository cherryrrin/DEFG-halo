import { useThemeStore, type ThemePreference } from '../theme/theme'
import { Select } from './controls'

/** Light/Dark for Halo's own interface. "Same as device" follows the OS until you pick one. */
export function ThemeToggle() {
  const preference = useThemeStore((state) => state.preference)
  const setPreference = useThemeStore((state) => state.setPreference)
  return (
    <Select
      label="App theme"
      value={preference}
      onChange={(v) => setPreference(v as ThemePreference)}
      options={[
        { value: 'system', label: 'Same as device' },
        { value: 'light', label: 'Light' },
        { value: 'dark', label: 'Dark' },
      ]}
    />
  )
}
