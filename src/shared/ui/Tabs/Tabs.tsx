import type { CSSProperties } from 'react'

import cn from 'classnames'

import s from './Tabs.module.scss'

type Props<T extends string> = {
  items: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
  className?: string
}

export const Tabs = <T extends string>(props: Props<T>) => {
  const { items, value, onChange, className } = props
  const activeIndex = Math.max(
    0,
    items.findIndex((item) => item.value === value)
  )
  const style = {
    '--tabs-count': items.length,
    '--tabs-active-index': activeIndex,
  } as CSSProperties

  return (
    <div className={cn(s.tabs, className)} role="tablist" style={style}>
      <span aria-hidden="true" className={s.indicator} />
      {items.map((item) => {
        const active = item.value === value
        return (
          <button
            key={item.value}
            aria-selected={active}
            className={cn(s.tab, { [s.active as string]: active })}
            onClick={() => onChange(item.value)}
            role="tab"
            type="button"
          >
            {item.label}
          </button>
        )
      })}
    </div>
  )
}
