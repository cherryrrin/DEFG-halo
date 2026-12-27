import { ColorTab, ExportTab, LightTab, MotionTab, ShapesTab } from './tabs'

/** The five groups of controls. The side panel and the drawer show them one after another; the mobile sheet shows one at a time. */
export const TABS = [
  { id: 'color', label: 'Color', Content: ColorTab },
  { id: 'shapes', label: 'Shapes', Content: ShapesTab },
  { id: 'light', label: 'Light', Content: LightTab },
  { id: 'motion', label: 'Motion', Content: MotionTab },
  { id: 'export', label: 'Export', Content: ExportTab },
] as const

export type TabId = (typeof TABS)[number]['id']

/** All the controls in a row (side panel and drawer). */
export function PanelContent() {
  return (
    <>
      {TABS.map(({ id, Content }) => (
        <Content key={id} />
      ))}
    </>
  )
}
