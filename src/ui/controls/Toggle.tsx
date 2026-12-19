import * as Label from '@radix-ui/react-label'
import * as Switch from '@radix-ui/react-switch'
import { useId } from 'react'

export interface ToggleProps {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
}

export function Toggle({ label, checked, onChange, disabled }: ToggleProps) {
  const id = useId()
  return (
    <div className="ctl-field ctl-row">
      <Label.Root className="ctl-label" htmlFor={id}>
        {label}
      </Label.Root>
      <Switch.Root
        id={id}
        className="ctl-switch"
        checked={checked}
        onCheckedChange={onChange}
        disabled={disabled}
      >
        <Switch.Thumb className="ctl-switch-thumb" />
      </Switch.Root>
    </div>
  )
}
