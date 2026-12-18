import { ChatCopyDictionary } from '../../constants'
import { MessagePart } from '../MessagePart'
import type { AgentMessage } from '../MessagePart'
import { TypingIndicator } from '../TypingIndicator'

import s from './ChatMessages.module.scss'

type Props = {
  messages: AgentMessage[]
  typing: boolean
  streaming: boolean
}

export const ChatMessages = (props: Props) => {
  const { messages, typing, streaming } = props

  if (messages.length === 0 && !typing) {
    return <p className={s.empty}>{ChatCopyDictionary.empty}</p>
  }

  return (
    <ol
      aria-busy={streaming || undefined}
      aria-live="polite"
      className={s.list}
    >
      {messages.map((message) => (
        <li key={message.id} className={s.message}>
          {message.parts.map((part, index) => (
            <MessagePart
              key={'id' in part && part.id ? part.id : `${message.id}-${index}`}
              part={part}
              role={message.role}
            />
          ))}
        </li>
      ))}
      {typing && (
        <li className={s.message}>
          <TypingIndicator />
        </li>
      )}
    </ol>
  )
}
