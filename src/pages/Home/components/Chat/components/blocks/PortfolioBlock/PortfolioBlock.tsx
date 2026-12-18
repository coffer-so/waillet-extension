import { useState } from 'react'

import type { WalletUiBlockOf, WalletUiToken } from '@/shared/lib/walletUi'
import type { ChainId } from '@/shared/types/chain'
import { Badge } from '@/shared/ui/Badge'
import { Button } from '@/shared/ui/Button'
import { ListRow } from '@/shared/ui/ListRow'
import { TokenIcon } from '@/shared/ui/TokenIcon'

import {
  assetKey,
  assetLabel,
  formatDollars,
  formatPriceUsd,
  formatRawToken,
  formatUnixTime,
} from '../../../lib/displayFormat'
import { BlockCard } from '../../BlockCard'
import type { BlockBadge } from '../../BlockCard'

import s from './PortfolioBlock.module.scss'

type Props = {
  block: WalletUiBlockOf<'portfolio'>
  chain: ChainId
}

const PortfolioCopyDictionary = {
  title: 'Tokens',
  total: 'Total',
  known: 'Known value',
  partial: 'Partial',
  unavailable: 'Unavailable',
  unavailableHint: 'Balances are unavailable right now.',
  empty: 'No tokens on this network.',
  flagged: 'Flagged',
  noPrice: 'No price',
  showAll: 'Show all',
  showLess: 'Show less',
  dash: '—',
} as const satisfies Record<string, string>

const COLLAPSED_ROWS = 6

const CoverageBadgeDictionary = {
  complete: null,
  partial: { label: PortfolioCopyDictionary.partial, tone: 'warning' },
  unavailable: { label: PortfolioCopyDictionary.unavailable, tone: 'warning' },
} as const satisfies Record<Props['block']['coverage'], BlockBadge | null>

const unpricedLabel = (count: number) =>
  `${count} unpriced ${count === 1 ? 'token' : 'tokens'}`

const priceLine = (token: WalletUiToken) =>
  token.priceUsd === null || token.priceAt === null
    ? PortfolioCopyDictionary.noPrice
    : `${formatPriceUsd(token.priceUsd)} · ${formatUnixTime(token.priceAt)}`

const TokenRow = (props: { token: WalletUiToken; chain: ChainId }) => {
  const { token, chain } = props
  const label = assetLabel(chain, token.asset, token.symbol)

  return (
    <ListRow
      avatar={
        token.flagged ? (
          <TokenIcon symbol={label} />
        ) : (
          <TokenIcon
            symbol={label}
            token={{ chain, id: assetKey(chain, token.asset) }}
          />
        )
      }
      badge={
        token.flagged ? (
          <Badge tone="warning">{PortfolioCopyDictionary.flagged}</Badge>
        ) : null
      }
      primaryValue={
        token.valueUsd === null
          ? PortfolioCopyDictionary.dash
          : formatDollars(token.valueUsd)
      }
      secondaryValue={`${formatRawToken(token.amount, token.decimals)} ${label}`}
      subtitle={priceLine(token)}
      title={label}
    />
  )
}

export const PortfolioBlock = (props: Props) => {
  const { chain, block } = props
  const [expanded, setExpanded] = useState(false)

  const complete = block.totalUsd !== null
  const value = block.totalUsd ?? block.knownUsd
  const shown = expanded ? block.tokens : block.tokens.slice(0, COLLAPSED_ROWS)
  const hidden = block.tokens.length - COLLAPSED_ROWS

  const renderTokens = () => {
    if (block.tokens.length === 0) {
      return (
        <p className={s.hint}>
          {block.coverage === 'unavailable'
            ? PortfolioCopyDictionary.unavailableHint
            : PortfolioCopyDictionary.empty}
        </p>
      )
    }
    return (
      <ul className={s.list}>
        {shown.map((token, index) => (
          <li key={`${assetKey(chain, token.asset)}-${index}`}>
            <TokenRow chain={chain} token={token} />
          </li>
        ))}
      </ul>
    )
  }

  return (
    <BlockCard
      badge={CoverageBadgeDictionary[block.coverage]}
      footer={
        hidden > 0 ? (
          <Button
            onClick={() => setExpanded((current) => !current)}
            size="sm"
            variant="secondary"
          >
            {expanded
              ? PortfolioCopyDictionary.showLess
              : `${PortfolioCopyDictionary.showAll} (${block.tokens.length})`}
          </Button>
        ) : null
      }
      title={PortfolioCopyDictionary.title}
    >
      <div className={s.summary}>
        <span className={s.label}>
          {complete
            ? PortfolioCopyDictionary.total
            : PortfolioCopyDictionary.known}
        </span>
        <span className={s.value}>
          {value === null ? PortfolioCopyDictionary.dash : formatDollars(value)}
        </span>
        {block.unpriced > 0 && (
          <span className={s.label}>{unpricedLabel(block.unpriced)}</span>
        )}
      </div>
      {renderTokens()}
    </BlockCard>
  )
}
