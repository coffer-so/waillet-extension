import type { PriceMap } from '@/shared/api/queries/prices'
import { ChainDictionary } from '@/shared/config/chains'
import type { ChainId } from '@/shared/types/chain'
import { Button } from '@/shared/ui/Button'
import { ListRow } from '@/shared/ui/ListRow'
import { Skeleton } from '@/shared/ui/Skeleton'
import { TokenIcon } from '@/shared/ui/TokenIcon'
import { formatTokenAmount } from '@/shared/utils/format'

import { formatUsd } from '../../lib/formatUsd'
import { tokenUsdValue } from '../../lib/portfolio'
import { useBalances } from '../../lib/useBalances'

import s from './Balances.module.scss'

type Props = {
  chain: ChainId
  address: string | null
  prices?: PriceMap | null
}

const BalancesCopyDictionary = {
  title: 'Assets',
  loading: 'Loading balances',
  unavailable: 'Unavailable',
  unavailableHint: 'Balances could not be loaded from the network.',
  retry: 'Retry',
  empty: 'No tokens on this network yet.',
} as const satisfies Record<string, string>

const SKELETON_ROWS = 2

export const Balances = (props: Props) => {
  const { chain, address, prices = null } = props
  const { data, loading, refetching, refetch } = useBalances(chain, address)

  const renderContent = () => {
    if (loading) {
      return (
        <div
          aria-busy="true"
          aria-label={BalancesCopyDictionary.loading}
          className={s.list}
          role="list"
        >
          {Array.from({ length: SKELETON_ROWS }, (_, index) => (
            <div key={index} className={s.skeletonRow} role="listitem">
              <Skeleton circle height={40} width={40} />
              <Skeleton width="40%" />
              <Skeleton className={s.skeletonValue} width={56} />
            </div>
          ))}
        </div>
      )
    }

    if (data?.status !== 'ok') {
      return (
        <div className={s.unavailable}>
          <div className={s.unavailableText}>
            <p className={s.unavailableTitle}>
              {BalancesCopyDictionary.unavailable}
            </p>
            <p className={s.hint}>{BalancesCopyDictionary.unavailableHint}</p>
          </div>
          <Button
            disabled={!address}
            loading={refetching}
            onClick={() => void refetch()}
            size="sm"
            variant="secondary"
          >
            {BalancesCopyDictionary.retry}
          </Button>
        </div>
      )
    }

    if (data.balances.length === 0) {
      return <p className={s.hint}>{BalancesCopyDictionary.empty}</p>
    }

    return (
      <ul className={s.list}>
        {data.balances.map((balance) => {
          const usd = tokenUsdValue(balance, prices)
          return (
            <li key={balance.id}>
              <ListRow
                avatar={<TokenIcon symbol={balance.symbol} token={balance} />}
                primaryValue={formatTokenAmount(balance.raw, balance.decimals)}
                secondaryValue={usd === null ? undefined : formatUsd(usd)}
                subtitle={ChainDictionary[balance.chain].label}
                title={balance.symbol}
              />
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <section className={s.balances}>
      <h2 className={s.title}>{BalancesCopyDictionary.title}</h2>
      {renderContent()}
    </section>
  )
}
