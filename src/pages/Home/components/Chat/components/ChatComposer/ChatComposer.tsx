import { useEffect, useRef } from 'react'

import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'

import sendSvg from '@/shared/assets/icons/actions/send.svg?raw'
import { Icon } from '@/shared/ui/Icon'
import { Input } from '@/shared/ui/Input'
import { Spinner } from '@/shared/ui/Spinner'

import { ChatCopyDictionary } from '../../constants'
import type { ChatDraft } from '../../constants'
import { messageSchema } from '../../lib/messageSchema'
import type { MessageValues } from '../../lib/messageSchema'

import s from './ChatComposer.module.scss'

type Props = {
  draft?: ChatDraft | null
  sending: boolean
  onSend: (message: string) => boolean | void
}

export const ChatComposer = (props: Props) => {
  const { draft = null, sending, onSend } = props
  const inputRef = useRef<HTMLInputElement | null>(null)
  const { control, register, handleSubmit, reset, setValue } =
    useForm<MessageValues>({
      resolver: zodResolver(messageSchema),
      defaultValues: { message: '' },
    })
  const message = useWatch({ control, name: 'message' })
  const empty = message.trim() === ''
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
    if (!sending && onSend(values.message) !== false) reset()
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
      <button
        aria-busy={sending || undefined}
        aria-label={ChatCopyDictionary.send}
        className={s.send}
        disabled={empty || sending}
        title={ChatCopyDictionary.send}
        type="submit"
      >
        {sending ? (
          <Spinner className={s.sendIcon} />
        ) : (
          <Icon className={s.sendIcon} svg={sendSvg} />
        )}
      </button>
    </form>
  )
}
