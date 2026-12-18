import { useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'

import { UnlockPrompt } from '@/features/ActionReview'

import s from './Chat.module.scss'
import { ChatComposer, ChatMessages } from './components'
import type { ChatDraft } from './constants'
import { useAgentChat } from './hooks/useAgentChat'

type Props = {
  draft?: ChatDraft | null
  aboveComposer?: ReactNode
}

export const Chat = (props: Props) => {
  const { draft = null, aboveComposer = null } = props
  const chat = useAgentChat()
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const typing = chat.status === 'submitted'

  useLayoutEffect(() => {
    const element = scrollRef.current
    if (element) element.scrollTop = element.scrollHeight
  }, [chat.data, typing])

  return (
    <section className={s.chat}>
      <div ref={scrollRef} className={s.messages}>
        <ChatMessages
          messages={chat.data}
          streaming={chat.status === 'streaming'}
          typing={typing}
        />
      </div>
      {chat.locked && <UnlockPrompt onUnlocked={chat.onUnlocked} />}
      <div className={s.dock}>
        {aboveComposer}
        <ChatComposer draft={draft} onSend={chat.send} sending={chat.loading} />
      </div>
    </section>
  )
}
