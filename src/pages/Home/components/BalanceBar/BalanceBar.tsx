import { useModal } from '@/providers/ModalProvider'
import { useNetwork } from '@/providers/NetworkProvider'
import receiveSvg from '@/shared/assets/icons/actions/receive.svg?raw'
import sendSvg from '@/shared/assets/icons/actions/send.svg?raw'
import walletSvg from '@/shared/assets/icons/actions/wallet.svg?raw'
import type { WalletAddresses } from '@/shared/types/chain'
import { Icon } from '@/shared/ui/Icon'
import { Skeleton } from '@/shared/ui/Skeleton'

import {
  formatSignedPercent,
  formatSignedUsd,
  formatUsd,
} from '../../lib/formatUsd'
import { usePortfolio } from '../../lib/usePortfolio'
import { ReceiveModal } from '../ReceiveModal'
import { SendModal } from '../SendModal'
import { TokensModal } from '../TokensModal'

import s from './BalanceBar.module.scss'

type Props = {
  addresses: WalletAddresses | null
}

const BalanceBarCopyDictionary = {
  total: 'Total balance',
  loading: 'Loading total balance',
  missing: '—',
  change: '24h',
  actions: 'Wallet actions',
  tokens: 'Tokens',
  send: 'Send tokens',
  receive: 'Receive',
} as const satisfies Record<string, string>

export const BalanceBar = (props: Props) => {
  const { addresses } = props
  const { activeChain } = useNetwork()
  const { openModal } = useModal()
  const portfolio = usePortfolio(addresses)
  const address = addresses?.[activeChain] ?? null

  const actions = [
    {
      key: 'tokens',
      svg: walletSvg,
      label: BalanceBarCopyDictionary.tokens,
      disabled: !addresses,
      onClick: () => {
        if (addresses)
          openModal(TokensModal, { addresses, initialChain: activeChain })
      },
    },
    {
      key: 'send',
      svg: sendSvg,
      label: BalanceBarCopyDictionary.send,
      disabled: !address,
      onClick: () => {
        if (address) openModal(SendModal, { chain: activeChain, address })
      },
    },
    {
      key: 'receive',
      svg: receiveSvg,
      label: BalanceBarCopyDictionary.receive,
      disabled: !addresses,
      onClick: () => {
        if (addresses) openModal(ReceiveModal, { addresses })
      },
    },
  ]

  const renderTotal = () => {
    if (portfolio.loading) {
      return (
        <section
          aria-busy="true"
          aria-label={BalanceBarCopyDictionary.loading}
          className={s.total}
        >
          <Skeleton height={16} width={88} />
        </section>
      )
    }

    const { data } = portfolio

    return (
      <section aria-label={BalanceBarCopyDictionary.total} className={s.total}>
        <span className={s.value}>
          {data ? formatUsd(data.total) : BalanceBarCopyDictionary.missing}
        </span>
        {data && (
          <span
            className={s.change}
            title={`${formatSignedUsd(data.change)} ${BalanceBarCopyDictionary.change}`}
          >
            {formatSignedPercent(data.changePercent)}
            <span className={s.period}>{BalanceBarCopyDictionary.change}</span>
          </span>
        )}
      </section>
    )
  }

  return (
    <div className={s.bar}>
      {renderTotal()}
      <nav aria-label={BalanceBarCopyDictionary.actions} className={s.actions}>
        {actions.map(({ key, svg, label, disabled, onClick }) => (
          <button
            key={key}
            aria-label={label}
            className={s.action}
            disabled={disabled}
            onClick={onClick}
            title={label}
            type="button"
          >
            <Icon className={s.icon} svg={svg} />
          </button>
        ))}
      </nav>
    </div>
  )
}
