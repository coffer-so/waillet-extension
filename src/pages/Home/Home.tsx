import { useState } from 'react'

import { useModal } from '@/providers/ModalProvider'
import { useNetwork } from '@/providers/NetworkProvider'
import { useSession } from '@/providers/SessionProvider'
import agentSvg from '@/shared/assets/icons/actions/agent.svg?raw'
import { Icon } from '@/shared/ui/Icon'

import { ActionTiles } from './components/ActionTiles'
import type { HomeAction } from './components/ActionTiles'
import { AgentSheet } from './components/AgentSheet'
import { Balances } from './components/Balances'
import { Chat } from './components/Chat'
import type { ChatDraft } from './components/Chat'
import { HomeHeader } from './components/HomeHeader'
import { ReceiveModal } from './components/ReceiveModal'
import { TotalBalance } from './components/TotalBalance'
import s from './Home.module.scss'
import { usePortfolio } from './lib/usePortfolio'

const HomeCopyDictionary = {
  askAgent: 'Ask agent',
  sendDraft: 'Send ',
  swapDraft: 'Swap ',
} as const satisfies Record<string, string>

type SheetState = {
  open: boolean
  draft: ChatDraft | null
}

export const Home = () => {
  const { activeChain } = useNetwork()
  const { addresses } = useSession()
  const { openModal } = useModal()
  const portfolio = usePortfolio(addresses)
  const [sheet, setSheet] = useState<SheetState>({ open: false, draft: null })
  const address = addresses?.[activeChain] ?? null

  const openAgent = (text: string) =>
    setSheet((current) => ({
      open: true,
      draft: { id: (current.draft?.id ?? 0) + 1, text },
    }))

  const closeAgent = () => setSheet((current) => ({ ...current, open: false }))

  const handleAction = (action: HomeAction) => {
    if (action === 'send') openAgent(HomeCopyDictionary.sendDraft)
    if (action === 'swap') openAgent(HomeCopyDictionary.swapDraft)
    if (action === 'agent') openAgent('')
    if (action === 'receive' && addresses)
      openModal(ReceiveModal, { addresses })
  }

  return (
    <div className={s.page}>
      <div aria-hidden={sheet.open} className={s.home} inert={sheet.open}>
        <HomeHeader addresses={addresses} onOpenAgent={() => openAgent('')} />
        <main className={s.content}>
          <TotalBalance data={portfolio.data} loading={portfolio.loading} />
          <ActionTiles onAction={handleAction} />
          <Balances
            address={address}
            chain={activeChain}
            prices={portfolio.prices}
          />
        </main>
        <div className={s.dock}>
          <button
            className={s.askAgent}
            onClick={() => openAgent('')}
            type="button"
          >
            <Icon className={s.askAgentIcon} svg={agentSvg} />
            {HomeCopyDictionary.askAgent}
          </button>
        </div>
      </div>
      <AgentSheet onClose={closeAgent} open={sheet.open}>
        <Chat draft={sheet.draft} />
      </AgentSheet>
    </div>
  )
}
