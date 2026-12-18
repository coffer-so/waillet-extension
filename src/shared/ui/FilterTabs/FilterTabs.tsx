import cn from 'classnames'

import s from './FilterTabs.module.scss'

type Props<T extends string> = {
  items: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
  className?: string
}

export const FilterTabs = <T extends string>(props: Props<T>) => {
  const { items, value, onChange, className } = props

  return (
    <div className={cn(s.tabs, className)} role="tablist">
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
