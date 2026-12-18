import { useEffect } from 'react'

import { UnlockPrompt } from '@/features/ActionReview'
import { useNetwork } from '@/providers/NetworkProvider'
import { useSession } from '@/providers/SessionProvider'
import { Button } from '@/shared/ui/Button'

import s from './Chat.module.scss'
import { ChatComposer, ChatMessages } from './components'
import { ChatCopyDictionary } from './constants'
import type { ChatDraft } from './constants'
import { useAgentChat } from './hooks/useAgentChat'
import { useProposals } from './hooks/useProposals'
import { buildProposals } from './lib/buildProposals'

type Props = {
  draft?: ChatDraft | null
}

export const Chat = (props: Props) => {
  const { draft = null } = props
  const { activeChain, onChainChange } = useNetwork()
  const { addresses } = useSession()
  const chat = useAgentChat()
  const proposals = useProposals(chat.notify)
  const { discard } = proposals

  useEffect(() => onChainChange(() => discard()), [onChainChange, discard])

  useEffect(() => {
    discard()
  }, [addresses?.solana, addresses?.avalanche, discard])

  const handleSend = async (message: string) => {
    const chain = activeChain
    const startedAt = proposals.begin()
    const evmAddress = chain === 'avalanche' ? addresses?.avalanche : undefined
    const reply = await chat.send(message, chain, evmAddress)
    if (!reply || !addresses) return
    const built = await buildProposals(reply, message, addresses)
    if (startedAt !== proposals.begin()) return
    if ('notice' in built) {
      chat.notify(built.notice)
      return
    }
    proposals.enqueue(built.requests, startedAt)
  }

  const handleNewChat = async () => {
    discard()
    await chat.newChat()
  }

  return (
    <section className={s.chat}>
      <header className={s.header}>
        <h2 className={s.title}>{ChatCopyDictionary.title}</h2>
        <Button
          disabled={chat.loading}
          onClick={() => void handleNewChat()}
          size="sm"
          variant="secondary"
        >
          {ChatCopyDictionary.newChat}
        </Button>
      </header>
      <div className={s.messages}>
        <ChatMessages entries={chat.data} />
      </div>
      {chat.locked && <UnlockPrompt onUnlocked={chat.onUnlocked} />}
      <div className={s.dock}>
        <ChatComposer
          draft={draft}
          onSend={(message) => void handleSend(message)}
          sending={chat.loading}
        />
      </div>
    </section>
  )
}
