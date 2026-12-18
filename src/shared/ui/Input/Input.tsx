import type { ChangeEvent, ComponentPropsWithRef } from 'react'

import cn from 'classnames'

import s from './Input.module.scss'

type Props = ComponentPropsWithRef<'input'>

const normalizeDecimalComma = (input: HTMLInputElement) => {
  const next = input.value.replace(/,/g, '.')
  if (next === input.value) return
  const { selectionStart, selectionEnd } = input
  input.value = next
  input.setSelectionRange(selectionStart, selectionEnd)
}

export const Input = (props: Props) => {
  const { inputMode, onChange, className, type = 'text', ...rest } = props

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (inputMode === 'decimal') normalizeDecimalComma(event.target)
    onChange?.(event)
  }

  return (
    <input
      {...rest}
      className={cn(s.input, className)}
      inputMode={inputMode}
      onChange={handleChange}
      type={type}
    />
  )
}
