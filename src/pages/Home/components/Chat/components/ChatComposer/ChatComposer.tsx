import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'

import { Button } from '@/shared/ui/Button'
import { Input } from '@/shared/ui/Input'

import { ChatCopyDictionary } from '../../constants'
import { messageSchema } from '../../lib/messageSchema'
import type { MessageValues } from '../../lib/messageSchema'

import s from './ChatComposer.module.scss'

type Props = {
  sending: boolean
  onSend: (message: string) => void
}

export const ChatComposer = (props: Props) => {
  const { sending, onSend } = props
  const { register, handleSubmit, reset } = useForm<MessageValues>({
    resolver: zodResolver(messageSchema),
    defaultValues: { message: '' },
  })

  const onSubmit = (values: MessageValues) => {
    reset()
    onSend(values.message)
  }

  return (
    <form className={s.composer} noValidate onSubmit={handleSubmit(onSubmit)}>
      <Input
        {...register('message')}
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
