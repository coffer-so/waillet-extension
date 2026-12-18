import { ChainDictionary } from '@/shared/config/chains'
import { useClipboard } from '@/shared/hooks/useClipboard'
import type { ChainId } from '@/shared/types/chain'
import { Button } from '@/shared/ui/Button'

import s from './ReceiveAddress.module.scss'

type Props = {
  chain: ChainId
  address: string
}

const ReceiveAddressCopyDictionary = {
  copy: 'Copy',
  copied: 'Copied',
} as const satisfies Record<string, string>

export const ReceiveAddress = (props: Props) => {
  const { chain, address } = props
  const { copy, copied } = useClipboard()

  return (
    <div className={s.card}>
      <div className={s.text}>
        <p className={s.chain}>{ChainDictionary[chain].label}</p>
        <p className={s.address}>{address}</p>
      </div>
      <Button
        onClick={() => {
          copy(address).catch(() => undefined)
        }}
        size="sm"
        variant="secondary"
      >
        {copied
          ? ReceiveAddressCopyDictionary.copied
          : ReceiveAddressCopyDictionary.copy}
      </Button>
    </div>
  )
}
