import cn from 'classnames'

import s from './Switch.module.scss'

type Props = {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  disabled?: boolean
  className?: string
}

export const Switch = (props: Props) => {
  const { checked, onChange, label, disabled = false, className } = props

  return (
    <button
      aria-checked={checked}
      aria-label={label}
      className={cn(s.switch, { [s.on as string]: checked }, className)}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      role="switch"
      type="button"
    >
      <span className={s.knob} />
    </button>
  )
}
