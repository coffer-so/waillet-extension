import type { ReactNode } from 'react'

import { ChatCopyDictionary } from '../../constants'
import { MessagePart } from '../MessagePart'
import type { AgentMessage } from '../MessagePart'
import { TypingIndicator } from '../TypingIndicator'

import s from './ChatMessages.module.scss'

type Props = {
  messages: AgentMessage[]
  typing: boolean
  streaming: boolean
  welcome?: ReactNode
  welcomeAt?: number | null
}

export const ChatMessages = (props: Props) => {
  const {
    messages,
    typing,
    streaming,
    welcome = null,
    welcomeAt = null,
  } = props
  const showWelcome = welcome !== null && welcomeAt !== null

  if (messages.length === 0 && !typing && !showWelcome) {
    return <p className={s.empty}>{ChatCopyDictionary.empty}</p>
  }

  const welcomeItem = showWelcome ? (
    <li key="welcome" className={s.message}>
      {welcome}
    </li>
  ) : null

  return (
    <ol
      aria-busy={streaming || undefined}
      aria-live="polite"
      className={s.list}
    >
      {messages.map((message, index) => [
        index === welcomeAt ? welcomeItem : null,
        <li key={message.id} className={s.message}>
          {message.parts.map((part, partIndex) => (
            <MessagePart
              key={
                'id' in part && part.id ? part.id : `${message.id}-${partIndex}`
              }
              part={part}
              role={message.role}
            />
          ))}
        </li>,
      ])}
      {welcomeAt !== null && welcomeAt >= messages.length && welcomeItem}
      {typing && (
        <li className={s.message}>
          <TypingIndicator />
        </li>
      )}
    </ol>
  )
}
