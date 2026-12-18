import { useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'

import cn from 'classnames'

import { UnlockPrompt } from '@/features/ActionReview'

import s from './Chat.module.scss'
import { ChatComposer, ChatMessages, WelcomeBubble } from './components'
import type { ChatDraft } from './constants'
import { ChatActionsContext } from './context'
import { useAgentChat } from './hooks/useAgentChat'
import { useWalletWelcome } from './hooks/useWalletWelcome'

type Props = {
  draft?: ChatDraft | null
  aboveComposer?: ReactNode
}

export const Chat = (props: Props) => {
  const { draft = null, aboveComposer = null } = props
  const chat = useAgentChat()
  const welcome = useWalletWelcome(chat.lastMessageId)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const typing = chat.status === 'submitted'
  const welcomeAt =
    welcome.phase === 'idle' ? null : chat.slotAfter(welcome.anchor)
  const started = typing || chat.data.length > 0 || welcomeAt !== null

  useLayoutEffect(() => {
    const element = scrollRef.current
    if (element) element.scrollTop = element.scrollHeight
  }, [chat.data, typing, welcome])

  return (
    <ChatActionsContext value={chat.actions}>
      <section className={cn(s.chat, { [s.started as string]: started })}>
        <div ref={scrollRef} className={s.messages}>
          <ChatMessages
            messages={chat.data}
            streaming={chat.status === 'streaming'}
            typing={typing}
            welcome={
              welcome.phase === 'idle' ? null : (
                <WelcomeBubble state={welcome} />
              )
            }
            welcomeAt={welcomeAt}
          />
        </div>
        {chat.locked && <UnlockPrompt onUnlocked={chat.onUnlocked} />}
        <div className={s.dock}>
          {aboveComposer}
          <ChatComposer
            draft={chat.draft ?? draft}
            onSend={chat.send}
            sending={chat.loading}
          />
        </div>
        <div aria-hidden className={s.spacer} />
      </section>
    </ChatActionsContext>
  )
}
