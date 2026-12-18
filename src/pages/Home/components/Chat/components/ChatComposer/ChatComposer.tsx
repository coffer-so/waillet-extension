import { useEffect, useRef } from 'react'

import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'

import { Button } from '@/shared/ui/Button'
import { Input } from '@/shared/ui/Input'

import { ChatCopyDictionary } from '../../constants'
import type { ChatDraft } from '../../constants'
import { messageSchema } from '../../lib/messageSchema'
import type { MessageValues } from '../../lib/messageSchema'

import s from './ChatComposer.module.scss'

type Props = {
  draft?: ChatDraft | null
  sending: boolean
  onSend: (message: string) => void
}

export const ChatComposer = (props: Props) => {
  const { draft = null, sending, onSend } = props
  const inputRef = useRef<HTMLInputElement | null>(null)
  const { register, handleSubmit, reset, setValue } = useForm<MessageValues>({
    resolver: zodResolver(messageSchema),
    defaultValues: { message: '' },
  })
  const { ref: registerRef, ...messageField } = register('message')

  useEffect(() => {
    if (!draft) return
    setValue('message', draft.text)
    const input = inputRef.current
    if (!input) return
    input.focus()
    input.setSelectionRange(draft.text.length, draft.text.length)
  }, [draft, setValue])

  const onSubmit = (values: MessageValues) => {
    reset()
    onSend(values.message)
  }

  return (
    <form className={s.composer} noValidate onSubmit={handleSubmit(onSubmit)}>
      <Input
        {...messageField}
        ref={(element) => {
          registerRef(element)
          inputRef.current = element
        }}
        aria-label={ChatCopyDictionary.placeholder}
        autoComplete="off"
        className={s.input}
        placeholder={ChatCopyDictionary.placeholder}
      />
      <Button loading={sending} type="submit">
        {ChatCopyDictionary.send}
      </Button>
    </form>
  )
}
