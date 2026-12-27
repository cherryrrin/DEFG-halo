import * as Label from '@radix-ui/react-label'
import * as RadixSelect from '@radix-ui/react-select'
import { useId } from 'react'
import { usePortalContainer } from './PortalContext'

export interface SelectOption {
  value: string
  label: string
}

export interface SelectProps {
  label: string
  value: string
  onChange: (value: string) => void
  options: SelectOption[]
  placeholder?: string
  disabled?: boolean
  /** Keep the label for screen readers but don't show it (the control explains itself). */
  hideLabel?: boolean
}

function Chevron() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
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

function Check() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path
        d="m2.5 6.5 2.5 2.5 4.5-5.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function Select({
  label,
  value,
  onChange,
  options,
  placeholder = 'Choose…',
  disabled,
  hideLabel,
}: SelectProps) {
  const id = useId()
  const container = usePortalContainer()
  return (
    <div className="ctl-field">
      <Label.Root
        className={hideLabel ? 'ctl-label ctl-visually-hidden' : 'ctl-label'}
        htmlFor={id}
      >
        {label}
      </Label.Root>
      <RadixSelect.Root value={value} onValueChange={onChange} disabled={disabled}>
        <RadixSelect.Trigger id={id} className="ctl-select-trigger">
          <RadixSelect.Value placeholder={placeholder} />
          <RadixSelect.Icon className="ctl-select-icon">
            <Chevron />
          </RadixSelect.Icon>
        </RadixSelect.Trigger>
        <RadixSelect.Portal container={container}>
          <RadixSelect.Content
            className="ctl-select-content"
            position="popper"
            sideOffset={4}
          >
            <RadixSelect.Viewport>
              {options.map((option) => (
                <RadixSelect.Item
                  key={option.value}
                  value={option.value}
                  className="ctl-select-item"
                >
                  <RadixSelect.ItemText>{option.label}</RadixSelect.ItemText>
                  <RadixSelect.ItemIndicator className="ctl-select-check">
                    <Check />
                  </RadixSelect.ItemIndicator>
                </RadixSelect.Item>
              ))}
            </RadixSelect.Viewport>
          </RadixSelect.Content>
        </RadixSelect.Portal>
      </RadixSelect.Root>
    </div>
  )
}
