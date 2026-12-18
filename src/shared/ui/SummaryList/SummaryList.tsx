import type { ReactNode } from 'react'

import cn from 'classnames'

import s from './SummaryList.module.scss'

type SummaryTone = 'default' | 'positive' | 'negative' | 'warning'

type Props = {
  items: { label: string; value: ReactNode; tone?: SummaryTone }[]
  className?: string
}

export const SummaryList = (props: Props) => {
  const { items, className } = props

  return (
    <ul className={cn(s.summary, className)}>
      {items.map((item, index) => (
        <li key={`${item.label}-${index}`} className={s.row}>
          <span className={s.label}>{item.label}</span>
          <span className={cn(s.value, s[item.tone ?? 'default'])}>
            {item.value}
          </span>
        </li>
      ))}
    </ul>
  )
}
