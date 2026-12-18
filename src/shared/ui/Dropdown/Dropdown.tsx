import { type ReactNode, useEffect, useId, useRef, useState } from 'react'

import cn from 'classnames'

import s from './Dropdown.module.scss'

type DropdownItem = {
  label: string
  onSelect: () => void
  tone?: 'default' | 'negative'
}

type Props = {
  trigger: ReactNode
  items: DropdownItem[]
  label?: string
  align?: 'start' | 'end'
  className?: string
}

export const Dropdown = (props: Props) => {
  const { trigger, items, label, align = 'end', className } = props
  const [open, setOpen] = useState(false)
  const anchorRef = useRef<HTMLDivElement>(null)
  const menuId = useId()

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!anchorRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div ref={anchorRef} className={cn(s.anchor, className)}>
      <button
        aria-controls={open ? menuId : undefined}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={label}
        className={s.trigger}
        onClick={() => setOpen((value) => !value)}
        type="button"
      >
        {trigger}
      </button>
      {open && (
        <div className={cn(s.menu, s[align])} id={menuId} role="menu">
          {items.map((item) => (
            <button
              key={item.label}
              className={cn(s.item, {
                [s.negative as string]: item.tone === 'negative',
              })}
              onClick={() => {
                setOpen(false)
                item.onSelect()
              }}
              role="menuitem"
              type="button"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
