import { useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'

import cn from 'classnames'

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
  const started = typing || chat.data.length > 0

  useLayoutEffect(() => {
    const element = scrollRef.current
    if (element) element.scrollTop = element.scrollHeight
  }, [chat.data, typing])

  return (
    <section className={cn(s.chat, { [s.started as string]: started })}>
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
      <div aria-hidden className={s.spacer} />
    </section>
  )
}
