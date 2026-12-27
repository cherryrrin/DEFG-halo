import * as Collapsible from '@radix-ui/react-collapsible'
import type { ReactNode } from 'react'
import { usePrefs } from './prefs'

function Chevron() {
  return (
    <svg
      className="halo-advanced-chevron"
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M2.5 4.5 6 8l3.5-3.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** A folded-away block under a quiet heading. Open or closed is local to the page. */
export function Disclosure({
  title,
  testId,
  children,
}: {
  title: string
  testId?: string
  children: ReactNode
}) {
  return (
    <Collapsible.Root className="halo-advanced" data-testid={testId}>
      <Collapsible.Trigger className="halo-advanced-trigger">
        <span>{title}</span>
        <Chevron />
      </Collapsible.Trigger>
      <Collapsible.Content className="halo-advanced-content">
        {children}
      </Collapsible.Content>
    </Collapsible.Root>
  )
}

/**
 * The rarely needed controls of one section, folded away under "Advanced". Closed to start
 * with; whether you opened it is remembered per section.
 */
export function Advanced({ id, children }: { id: string; children: ReactNode }) {
  const open = usePrefs((s) => s.advancedOpen[id] ?? false)
  const setOpen = usePrefs((s) => s.setAdvancedOpen)
  return (
    <Collapsible.Root
      className="halo-advanced"
      open={open}
      onOpenChange={(next) => setOpen(id, next)}
      data-testid={`halo-advanced-${id}`}
    >
      <Collapsible.Trigger className="halo-advanced-trigger">
        <span>Advanced</span>
        <Chevron />
      </Collapsible.Trigger>
      <Collapsible.Content className="halo-advanced-content">
        {children}
      </Collapsible.Content>
    </Collapsible.Root>
  )
}
