import { useSyncExternalStore } from 'react'
import { GradientCanvas } from './GradientCanvas'
import { Panel } from './Panel'
import { Swatches } from './Swatches'

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

export function App() {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash)

  // /#/swatches shows the imported brand colors; everything else is the editor.
  if (hash === '#/swatches') return <Swatches />

  return (
    <>
      <GradientCanvas />
      <Panel />
    </>
  )
}
