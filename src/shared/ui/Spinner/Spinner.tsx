import cn from 'classnames'

import spinnerSvg from '@/shared/assets/icons/status/spinner.svg?raw'
import { Icon } from '@/shared/ui/Icon'

import s from './Spinner.module.scss'

const SpinnerCopyDictionary = {
  label: 'Loading',
} as const satisfies Record<string, string>

type Props = {
  label?: string
  className?: string
}

export const Spinner = (props: Props) => {
  const { label = SpinnerCopyDictionary.label, className } = props

  return (
    <span aria-label={label} className={cn(s.spinner, className)} role="status">
      <Icon className={s.glyph} svg={spinnerSvg} />
    </span>
  )
}
