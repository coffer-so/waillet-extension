import type { ComponentPropsWithRef, ReactNode } from 'react'

import cn from 'classnames'

import s from './IconActionButton.module.scss'

type Props = Omit<ComponentPropsWithRef<'button'>, 'children'> & {
  icon: ReactNode
  label: string
  active?: boolean
}

export const IconActionButton = (props: Props) => {
  const {
    icon,
    label,
    active = false,
    className,
    type = 'button',
    ...rest
  } = props

  return (
    <button
      {...rest}
      aria-label={label}
      className={cn(s.button, { [s.active as string]: active }, className)}
      title={label}
      type={type}
    >
      {icon}
    </button>
  )
}
