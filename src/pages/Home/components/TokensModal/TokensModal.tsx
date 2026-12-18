import { useState } from 'react'

import { ChainDictionary } from '@/shared/config/chains'
import type { ChainId, WalletAddresses } from '@/shared/types/chain'
import { Modal } from '@/shared/ui/Modal'
import { Tabs } from '@/shared/ui/Tabs'

import { usePortfolio } from '../../lib/usePortfolio'
import { Balances } from '../Balances'

import s from './TokensModal.module.scss'

type Props = {
  addresses: WalletAddresses
  initialChain: ChainId
  onClose: () => void
}

const TokensModalCopyDictionary = {
  title: 'Tokens',
} as const satisfies Record<string, string>

const CHAINS = ['solana', 'avalanche'] as const satisfies ChainId[]

const CHAIN_TABS = CHAINS.map((chain) => ({
  value: chain,
  label: ChainDictionary[chain].label,
}))

export const TokensModal = (props: Props) => {
  const { addresses, initialChain, onClose } = props
  const [chain, setChain] = useState<ChainId>(initialChain)
  const portfolio = usePortfolio(addresses)

  return (
    <Modal onClose={onClose} title={TokensModalCopyDictionary.title}>
      <div className={s.content}>
        <Tabs items={CHAIN_TABS} onChange={setChain} value={chain} />
        <Balances
          address={addresses[chain]}
          chain={chain}
          prices={portfolio.prices}
        />
      </div>
    </Modal>
  )
}
