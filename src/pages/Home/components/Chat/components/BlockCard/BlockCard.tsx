import type { ReactNode } from 'react'

import { Badge } from '@/shared/ui/Badge'

import s from './BlockCard.module.scss'

export type BlockBadge = {
  label: string
  tone: 'gold' | 'positive' | 'negative' | 'warning'
}

type Props = {
  title: string
  badge?: BlockBadge | null
  status?: string
  children?: ReactNode
  footer?: ReactNode
}

export const BlockCard = (props: Props) => {
  const { title, badge = null, status, children, footer } = props

  return (
    <article aria-label={title} className={s.card} data-status={status}>
      <header className={s.heading}>
        <h3 className={s.title}>{title}</h3>
        {badge && <Badge tone={badge.tone}>{badge.label}</Badge>}
      </header>
      {children}
      {footer && <footer className={s.footer}>{footer}</footer>}
    </article>
  )
}
