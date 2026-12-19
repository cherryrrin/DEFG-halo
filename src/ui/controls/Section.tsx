import * as Collapsible from '@radix-ui/react-collapsible'
import type { ReactNode } from 'react'

export interface SectionProps {
  title: string
  defaultOpen?: boolean
  children: ReactNode
}

export function Section({ title, defaultOpen = true, children }: SectionProps) {
  return (
    <Collapsible.Root className="ctl-section" defaultOpen={defaultOpen}>
      <h3 className="ctl-section-title">
        <Collapsible.Trigger className="ctl-section-trigger">
          <span>{title}</span>
          <svg
            className="ctl-section-chevron"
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
        </Collapsible.Trigger>
      </h3>
      <Collapsible.Content className="ctl-section-content">
        {children}
      </Collapsible.Content>
    </Collapsible.Root>
  )
}
