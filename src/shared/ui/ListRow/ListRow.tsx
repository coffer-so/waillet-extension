import type { ReactNode } from 'react'

import cn from 'classnames'

import s from './ListRow.module.scss'

type Props = {
  avatar: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  badge?: ReactNode
  primaryValue?: ReactNode
  secondaryValue?: ReactNode
  onClick?: () => void
  action?: { label: string; icon: ReactNode; onClick: () => void }
  className?: string
}

export const ListRow = (props: Props) => {
  const {
    avatar,
    title,
    subtitle,
    badge,
    primaryValue,
    secondaryValue,
    onClick,
    action,
    className,
  } = props

  const content = (
    <>
      <span className={s.avatar}>{avatar}</span>
      <span className={s.text}>
        <span className={s.titleLine}>
          <span className={s.title}>{title}</span>
          {badge}
        </span>
        {subtitle && <span className={s.subtitle}>{subtitle}</span>}
      </span>
      {(primaryValue || secondaryValue) && (
        <span className={s.values}>
          {primaryValue && <span className={s.primary}>{primaryValue}</span>}
          {secondaryValue && (
            <span className={s.secondary}>{secondaryValue}</span>
          )}
        </span>
      )}
    </>
  )

  return (
    <div className={cn(s.row, className)}>
      {onClick ? (
        <button
          className={cn(s.main, s.clickable)}
          onClick={onClick}
          type="button"
        >
          {content}
        </button>
      ) : (
        <div className={s.main}>{content}</div>
      )}
      {action && (
        <button
          aria-label={action.label}
          className={s.action}
          onClick={action.onClick}
          title={action.label}
          type="button"
        >
          {action.icon}
        </button>
      )}
    </div>
  )
}
