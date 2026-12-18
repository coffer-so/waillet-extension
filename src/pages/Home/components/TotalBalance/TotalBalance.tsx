import { Skeleton } from '@/shared/ui/Skeleton'

import {
  formatSignedPercent,
  formatSignedUsd,
  formatUsd,
} from '../../lib/formatUsd'
import type { PortfolioSummary } from '../../lib/portfolio'

import s from './TotalBalance.module.scss'

type Props = {
  data: PortfolioSummary | null
  loading: boolean
}

const TotalBalanceCopyDictionary = {
  label: 'Total balance',
  loading: 'Loading total balance',
  missing: '—',
} as const satisfies Record<string, string>

const toneOf = (value: number) => {
  if (value > 0) return 'positive'
  if (value < 0) return 'negative'
  return 'neutral'
}

export const TotalBalance = (props: Props) => {
  const { data, loading } = props

  if (loading) {
    return (
      <section
        aria-busy="true"
        aria-label={TotalBalanceCopyDictionary.loading}
        className={s.total}
      >
        <Skeleton height={48} width={168} />
        <Skeleton height={18} width={112} />
      </section>
    )
  }

  return (
    <section aria-label={TotalBalanceCopyDictionary.label} className={s.total}>
      <p className={s.value}>
        {data ? formatUsd(data.total) : TotalBalanceCopyDictionary.missing}
      </p>
      {data && (
        <p className={s.change} data-tone={toneOf(data.change)}>
          <span>{formatSignedUsd(data.change)}</span>
          <span className={s.percent}>
            {formatSignedPercent(data.changePercent)}
          </span>
        </p>
      )}
    </section>
  )
}
