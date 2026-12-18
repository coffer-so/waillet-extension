import type { ReactNode } from 'react'

import cn from 'classnames'

import s from './Badge.module.scss'

type Props = {
  tone?: 'gold' | 'positive' | 'negative' | 'warning'
  children: ReactNode
  className?: string
}

export const Badge = (props: Props) => {
  const { tone = 'gold', children, className } = props

  return <span className={cn(s.badge, s[tone], className)}>{children}</span>
}
