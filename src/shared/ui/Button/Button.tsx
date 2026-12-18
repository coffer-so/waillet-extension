import type { ComponentPropsWithRef, ReactNode } from 'react'

import cn from 'classnames'

import { Spinner } from '@/shared/ui/Spinner'

import s from './Button.module.scss'

type ButtonVariant = 'primary' | 'secondary' | 'positive' | 'negative'

type ButtonSize = 'sm' | 'md' | 'lg'

type OwnProps = {
  variant?: ButtonVariant
  size?: ButtonSize
  loading?: boolean
  fullWidth?: boolean
  className?: string
  children?: ReactNode
}

type Props =
  | (OwnProps & ComponentPropsWithRef<'button'> & { as?: 'button' })
  | (OwnProps & ComponentPropsWithRef<'a'> & { as: 'a' })

export const Button = (props: Props) => {
  const {
    as = 'button',
    variant = 'primary',
    size = 'md',
    loading = false,
    fullWidth = false,
    className,
    children,
    ...rest
  } = props

  const classes = cn(
    s.button,
    s[size],
    s[variant],
    { [s.fullWidth as string]: fullWidth, [s.loading as string]: loading },
    className
  )

  const content = (
    <>
      {loading && <Spinner className={s.spinner} />}
      {children}
    </>
  )

  if (as === 'a') {
    return (
      <a
        {...(rest as ComponentPropsWithRef<'a'>)}
        aria-busy={loading || undefined}
        aria-disabled={loading || undefined}
        className={classes}
      >
        {content}
      </a>
    )
  }

  const {
    type = 'button',
    disabled,
    ...buttonRest
  } = rest as ComponentPropsWithRef<'button'>

  return (
    <button
      {...buttonRest}
      aria-busy={loading || undefined}
      className={classes}
      disabled={disabled || loading}
      type={type}
    >
      {content}
    </button>
  )
}
