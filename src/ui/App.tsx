import { useSyncExternalStore } from 'react'
import { Drawer } from './Drawer'
import { GradientCanvas } from './GradientCanvas'
import { useLayout } from './layout'
import { PanelContent } from './Panel'
import { Sheet } from './Sheet'
import { Styleguide } from './Styleguide'
import { Swatches } from './Swatches'
import './layout.css'
import './sheet.css'
import './touch.css'

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

export function App() {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash)
  const layout = useLayout()

  // /#/swatches shows the imported brand colors, /#/styleguide every control (temporary);
  // everything else is the editor.
  if (hash === '#/swatches') return <Swatches />
  if (hash === '#/styleguide') return <Styleguide />

  return (
    <div className="halo-app" data-layout={layout} data-testid="halo-app">
      <GradientCanvas />
      {layout === 'desktop' ? (
        <aside className="halo-panel" data-testid="halo-panel" aria-label="Halo controls">
          <PanelContent />
        </aside>
      ) : layout === 'tablet' ? (
        <Drawer />
      ) : (
        <Sheet />
      )}
    </div>
  )
}
