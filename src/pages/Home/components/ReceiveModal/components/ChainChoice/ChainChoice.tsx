import chevronRightSvg from '@/shared/assets/icons/arrows/chevron-right.svg?raw'
import { ChainDictionary } from '@/shared/config/chains'
import type { ChainId, WalletAddresses } from '@/shared/types/chain'
import { Icon } from '@/shared/ui/Icon'
import { TokenIcon } from '@/shared/ui/TokenIcon'
import { shortenAddress } from '@/shared/utils/format'

import s from './ChainChoice.module.scss'

type Props = {
  addresses: WalletAddresses
  onSelect: (chain: ChainId) => void
}

const CHAIN_ORDER = ['solana', 'avalanche'] as const satisfies ChainId[]

export const ChainChoice = (props: Props) => {
  const { addresses, onSelect } = props

  return (
    <ul className={s.list}>
      {CHAIN_ORDER.map((chain) => (
        <li key={chain}>
          <button
            className={s.row}
            onClick={() => onSelect(chain)}
            type="button"
          >
            <TokenIcon
              size={36}
              symbol={ChainDictionary[chain].nativeToken.symbol}
              token={ChainDictionary[chain].nativeToken}
            />
            <span className={s.text}>
              <span className={s.chain}>{ChainDictionary[chain].label}</span>
              <span className={s.address}>
                {shortenAddress(addresses[chain])}
              </span>
            </span>
            <Icon className={s.chevron} svg={chevronRightSvg} />
          </button>
        </li>
      ))}
    </ul>
  )
}
