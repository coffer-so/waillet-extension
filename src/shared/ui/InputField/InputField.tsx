import { type ComponentProps, useId } from 'react'

import cn from 'classnames'

import { Input } from '@/shared/ui/Input'

import s from './InputField.module.scss'

type Props = ComponentProps<typeof Input> & {
  label: string
  hint?: string
  error?: string
}

export const InputField = (props: Props) => {
  const { label, hint, error, id, className, ...inputProps } = props
  const generatedId = useId()
  const inputId = id ?? generatedId
  const noteId = `${inputId}-note`
  const note = error ?? hint

  return (
    <div className={cn(s.field, className)}>
      <label className={s.label} htmlFor={inputId}>
        {label}
      </label>
      <Input
        {...inputProps}
        aria-describedby={note ? noteId : undefined}
        aria-invalid={error ? true : undefined}
        id={inputId}
      />
      {note && (
        <p className={cn(s.note, { [s.error as string]: error })} id={noteId}>
          {note}
        </p>
      )}
    </div>
  )
}
