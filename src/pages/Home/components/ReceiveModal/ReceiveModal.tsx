import { useState } from 'react'

import { ChainDictionary } from '@/shared/config/chains'
import type { ChainId, WalletAddresses } from '@/shared/types/chain'
import { Modal } from '@/shared/ui/Modal'

import { ChainChoice } from './components/ChainChoice'
import { ReceiveChain } from './components/ReceiveChain'
import s from './ReceiveModal.module.scss'

type Props = {
  addresses: WalletAddresses
  onClose: () => void
}

const ReceiveModalCopyDictionary = {
  title: 'Receive',
  hint: 'Choose the network to receive on.',
} as const satisfies Record<string, string>

export const ReceiveModal = (props: Props) => {
  const { addresses, onClose } = props
  const [chain, setChain] = useState<ChainId | null>(null)

  return (
    <Modal
      onBack={chain ? () => setChain(null) : undefined}
      onClose={onClose}
      title={
        chain
          ? `${ReceiveModalCopyDictionary.title} ${ChainDictionary[chain].label}`
          : ReceiveModalCopyDictionary.title
      }
    >
      {chain ? (
        <ReceiveChain address={addresses[chain]} chain={chain} />
      ) : (
        <div className={s.content}>
          <p className={s.hint}>{ReceiveModalCopyDictionary.hint}</p>
          <ChainChoice addresses={addresses} onSelect={setChain} />
        </div>
      )}
    </Modal>
  )
}
