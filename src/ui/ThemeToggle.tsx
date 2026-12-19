import { useResolvedTheme, useThemeStore } from '../theme/theme'
import { Button, Toggle } from './controls'

/** Light/Dark for Halo's own interface. Follows the OS until you pick one. */
export function ThemeToggle() {
  const preference = useThemeStore((state) => state.preference)
  const setPreference = useThemeStore((state) => state.setPreference)
  const resolved = useResolvedTheme()

  return (
    <>
      <Toggle
        label="Dark interface"
        checked={resolved === 'dark'}
        onChange={(dark) => setPreference(dark ? 'dark' : 'light')}
      />
      {preference !== 'system' && (
        <Button onClick={() => setPreference('system')}>Follow the system</Button>
      )}
    </>
  )
}
