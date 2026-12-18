import type { ChainId, WalletAddresses } from '@/shared/types/chain'
import { Modal } from '@/shared/ui/Modal'

import { usePortfolio } from '../../lib/usePortfolio'
import { Balances } from '../Balances'

import s from './TokensModal.module.scss'

type Props = {
  addresses: WalletAddresses
  chain: ChainId
  onClose: () => void
}

const TokensModalCopyDictionary = {
  title: 'Tokens',
} as const satisfies Record<string, string>

export const TokensModal = (props: Props) => {
  const { addresses, chain, onClose } = props
  const portfolio = usePortfolio(addresses)

  return (
    <Modal onClose={onClose} title={TokensModalCopyDictionary.title}>
      <div className={s.content}>
        <Balances
          address={addresses[chain]}
          chain={chain}
          prices={portfolio.prices}
        />
      </div>
    </Modal>
  )
}
