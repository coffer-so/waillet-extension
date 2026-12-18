import type { ReactNode } from 'react'

import cn from 'classnames'

import s from './Panel.module.scss'

type Props = {
  title?: ReactNode
  action?: ReactNode
  children?: ReactNode
  className?: string
}

export const Panel = (props: Props) => {
  const { title, action, children, className } = props

  return (
    <section className={cn(s.panel, className)}>
      {(title || action) && (
        <header className={s.heading}>
          {title && <h2 className={s.title}>{title}</h2>}
          {action && <div className={s.action}>{action}</div>}
        </header>
      )}
      <div className={s.body}>{children}</div>
    </section>
  )
}
