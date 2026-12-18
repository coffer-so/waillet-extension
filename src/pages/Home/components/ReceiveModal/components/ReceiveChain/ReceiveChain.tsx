import arrowLeftSvg from '@/shared/assets/icons/arrows/arrow-left.svg?raw'
import { ChainDictionary } from '@/shared/config/chains'
import { useClipboard } from '@/shared/hooks/useClipboard'
import type { ChainId } from '@/shared/types/chain'
import { Button } from '@/shared/ui/Button'
import { Icon } from '@/shared/ui/Icon'

import { QrCode } from '../QrCode'

import s from './ReceiveChain.module.scss'

type Props = {
  chain: ChainId
  address: string
  onBack: () => void
}

const ReceiveChainCopyDictionary = {
  back: 'Back to networks',
  copy: 'Copy address',
  copied: 'Copied',
  qr: 'QR code of the address',
  hint: 'Send only {chain} network assets to this address.',
} as const satisfies Record<string, string>

export const ReceiveChain = (props: Props) => {
  const { chain, address, onBack } = props
  const { copy, copied } = useClipboard()
  const label = ChainDictionary[chain].label

  return (
    <div className={s.content}>
      <button
        aria-label={ReceiveChainCopyDictionary.back}
        className={s.back}
        onClick={onBack}
        type="button"
      >
        <Icon className={s.backIcon} svg={arrowLeftSvg} />
        <span className={s.chain}>{label}</span>
      </button>
      <div className={s.qr}>
        <QrCode label={ReceiveChainCopyDictionary.qr} value={address} />
      </div>
      <p className={s.address}>{address}</p>
      <p className={s.hint}>
        {ReceiveChainCopyDictionary.hint.replace('{chain}', label)}
      </p>
      <Button
        fullWidth
        onClick={() => {
          copy(address).catch(() => undefined)
        }}
      >
        {copied
          ? ReceiveChainCopyDictionary.copied
          : ReceiveChainCopyDictionary.copy}
      </Button>
    </div>
  )
}
