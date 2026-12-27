import { useState } from 'react'
import type { ReactNode } from 'react'
import {
  Button,
  ColorPicker,
  PortalContext,
  Section,
  Select,
  Slider,
  Toggle,
} from './controls'
import './styleguide.css'

// TEMPORARY page for checking every control in Light and Dark side by side.
// Open /#/styleguide. Delete this file and its route in App.tsx when it is no longer needed.

const OPTIONS = [
  { value: 'red', label: 'DEFG Red' },
  { value: 'iris', label: 'Red + Iris' },
  { value: 'cool', label: 'Cool' },
]

/** A box forced to Light or Dark. Dropdowns inside it open inside it too. */
function ThemeScope({ mode, children }: { mode: 'light' | 'dark'; children: ReactNode }) {
  const [node, setNode] = useState<HTMLElement | null>(null)
  return (
    <div ref={setNode} data-theme={mode} className="sg-scope" data-testid={`sg-${mode}`}>
      <PortalContext.Provider value={node}>{children}</PortalContext.Provider>
    </div>
  )
}

function Showcase({ mode }: { mode: 'light' | 'dark' }) {
  const [slider, setSlider] = useState(40)
  const [on, setOn] = useState(true)
  const [choice, setChoice] = useState('red')
  const [color, setColor] = useState('#F6333F')

  return (
    <ThemeScope mode={mode}>
      <h2 className="text-h4">{mode === 'light' ? 'Light' : 'Dark'}</h2>

      <div className="sg-group" data-testid={`sg-${mode}-controls`}>
        <Section title="Slider">
          <Slider label="Amount" value={slider} onChange={setSlider} min={0} max={100} />
          <Slider
            label="Amount (disabled)"
            value={70}
            onChange={() => {}}
            min={0}
            max={100}
            disabled
          />
        </Section>
        <Section title="Toggle">
          <Toggle label="Enabled" checked={on} onChange={setOn} />
          <Toggle label="Off" checked={false} onChange={() => {}} />
          <Toggle label="Disabled" checked onChange={() => {}} disabled />
        </Section>
        <Section title="Select">
          <Select label="Palette" value={choice} onChange={setChoice} options={OPTIONS} />
          <Select
            label="Palette (disabled)"
            value="cool"
            onChange={() => {}}
            options={OPTIONS}
            disabled
          />
        </Section>
        <Section title="ColorPicker">
          <ColorPicker label="Accent" value={color} onChange={setColor} />
          <ColorPicker
            label="Accent (disabled)"
            value="#6D40CC"
            onChange={() => {}}
            disabled
          />
        </Section>
        <Section title="Button">
          <div className="sg-buttons">
            <Button variant="primary">Primary</Button>
            <Button>Secondary</Button>
            <Button disabled>Disabled</Button>
          </div>
        </Section>
        <Section title="Collapsed section" defaultOpen={false}>
          <p className="text-sm">You opened it.</p>
        </Section>
      </div>

      <div className="sg-type">
        <p className="text-h1">Heading 1</p>
        <p className="text-h2">Heading 2</p>
        <p className="text-h3">Heading 3</p>
        <p className="text-h4">Heading 4</p>
        <p className="text-h5">Heading 5</p>
        <p className="text-h6">Heading 6 in The Future Mono</p>
        <p className="text-lg">Paragraph large</p>
        <p className="text-md">Paragraph medium</p>
        <p className="text-sm">Paragraph small</p>
        <p className="text-xsm">Paragraph extra small</p>
      </div>
    </ThemeScope>
  )
}

export function Styleguide() {
  return (
    <main className="sg-page" data-testid="styleguide">
      <h1 className="text-h2">Styleguide</h1>
      <p className="text-sm">
        Temporary page. Every control, in Light and Dark, styled only by the DEFG tokens.
      </p>
      <div className="sg-columns">
        <Showcase mode="light" />
        <Showcase mode="dark" />
      </div>
    </main>
  )
}
