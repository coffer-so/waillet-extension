import type { ChainId, WalletAddresses } from '@/shared/types/chain'
import { Modal } from '@/shared/ui/Modal'

import { ReceiveAddress } from './components/ReceiveAddress'
import s from './ReceiveModal.module.scss'

type Props = {
  addresses: WalletAddresses
  onClose: () => void
}

const ReceiveModalCopyDictionary = {
  title: 'Receive',
  hint: 'Send only assets of the matching network to each address.',
} as const satisfies Record<string, string>

const CHAIN_ORDER = ['solana', 'avalanche'] as const satisfies ChainId[]

export const ReceiveModal = (props: Props) => {
  const { addresses, onClose } = props

  return (
    <Modal onClose={onClose} title={ReceiveModalCopyDictionary.title}>
      <div className={s.content}>
        <p className={s.hint}>{ReceiveModalCopyDictionary.hint}</p>
        <ul className={s.list}>
          {CHAIN_ORDER.map((chain) => (
            <li key={chain}>
              <ReceiveAddress address={addresses[chain]} chain={chain} />
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  )
}
