import type { ReactNode } from 'react'

import s from './MetricRow.module.scss'

type Props = {
  title: ReactNode
  subtitle?: ReactNode
  badge?: ReactNode
  primaryValue: ReactNode
  secondaryValue?: ReactNode
}

export const MetricRow = ({
  title,
  subtitle,
  badge,
  primaryValue,
  secondaryValue,
}: Props) => (
  <div className={s.row}>
    <div className={s.label}>
      <span className={s.name}>{title}</span>
      {badge}
    </div>
    <span className={s.primary}>{primaryValue}</span>
    {subtitle && <span className={s.detail}>{subtitle}</span>}
    {secondaryValue && <span className={s.secondary}>{secondaryValue}</span>}
  </div>
)
