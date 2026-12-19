import { Section, Slider } from './controls'
import { useHaloStore } from './store'
import { ThemeToggle } from './ThemeToggle'
import './panel.css'

/** Halo's control panel, built from the themed controls. */
export function Panel() {
  const speed = useHaloStore((state) => state.speed)
  const setSpeed = useHaloStore((state) => state.setSpeed)

  return (
    <aside className="halo-panel" data-testid="halo-panel" aria-label="Halo controls">
      <Section title="Placeholder gradient">
        <Slider
          label="Speed"
          value={speed}
          onChange={setSpeed}
          min={0}
          max={5}
          step={0.1}
        />
      </Section>
      <Section title="Interface">
        <ThemeToggle />
      </Section>
    </aside>
  )
}
