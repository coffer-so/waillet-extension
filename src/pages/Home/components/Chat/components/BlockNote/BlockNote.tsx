import type { ReactNode } from 'react'

import cn from 'classnames'

import s from './BlockNote.module.scss'

type Props = {
  tone?: 'muted' | 'warning'
  children: ReactNode
}

export const BlockNote = (props: Props) => {
  const { tone = 'muted', children } = props

  return <p className={cn(s.note, s[tone])}>{children}</p>
}
