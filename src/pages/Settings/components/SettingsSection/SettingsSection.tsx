import type { ReactNode } from 'react'

import s from './SettingsSection.module.scss'

type Props = {
  title: string
  children?: ReactNode
}

export const SettingsSection = (props: Props) => {
  const { title, children } = props

  return (
    <section className={s.section}>
      <h2 className={s.title}>{title}</h2>
      {children}
    </section>
  )
}
