import type { ReactNode } from 'react'

import cn from 'classnames'

import s from './EmptyState.module.scss'

type Props = {
  title: string
  description?: ReactNode
  icon?: ReactNode
  action?: ReactNode
  className?: string
}

export const EmptyState = (props: Props) => {
  const { title, description, icon, action, className } = props

  return (
    <div className={cn(s.shell, className)}>
      {icon && <span className={s.icon}>{icon}</span>}
      <p className={s.title}>{title}</p>
      {description && <p className={s.description}>{description}</p>}
      {action && <div className={s.action}>{action}</div>}
    </div>
  )
}
