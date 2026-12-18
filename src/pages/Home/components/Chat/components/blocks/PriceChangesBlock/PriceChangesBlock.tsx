import cn from 'classnames'

import type { WalletUiBlockOf, WalletUiToken } from '@/shared/lib/walletUi'
import type { ChainId } from '@/shared/types/chain'
import { ListRow } from '@/shared/ui/ListRow'
import { TokenIcon } from '@/shared/ui/TokenIcon'

import {
  assetKey,
  assetLabel,
  formatPriceUsd,
  formatSignedPercent,
  formatUnixTime,
} from '../../../lib/displayFormat'
import { BlockCard } from '../../BlockCard'

import s from './PriceChangesBlock.module.scss'

type Props = {
  block: WalletUiBlockOf<'priceChanges'>
  chain: ChainId
  tokens?: WalletUiToken[]
}

type ChangeRow = {
  key: string
  symbol: string
  now: WalletUiToken | null
  then: { priceUsd: string; at: number } | null
  changePct: number | null
}

const PriceChangesCopyDictionary = {
  title: '24h price changes',
  empty: 'No data right now',
  note: 'Market prices only. Excludes transfers and your profit or loss.',
  dash: '—',
} as const satisfies Record<string, string>

const changeTone = (changePct: number | null) => {
  if (changePct === null || changePct === 0) return null
  return changePct > 0 ? s.positive : s.negative
}

const priceText = (priceUsd: string | null | undefined) =>
  priceUsd ? formatPriceUsd(priceUsd) : PriceChangesCopyDictionary.dash

const timeText = (row: ChangeRow) => {
  const then = row.then ? formatUnixTime(row.then.at) : null
  const now = row.now?.priceAt ? formatUnixTime(row.now.priceAt) : null
  if (then && now) return `${then} → ${now}`
  return then ?? now ?? undefined
}

const buildRows = (props: Props): ChangeRow[] => {
  const { chain, block, tokens = [] } = props
  const byKey = new Map(
    tokens.map((token) => [assetKey(chain, token.asset), token])
  )
  const rows: ChangeRow[] = block.items.map((item) => {
    const key = assetKey(chain, item.asset)
    const now = byKey.get(key) ?? null
    return {
      key,
      symbol: assetLabel(chain, item.asset, now?.symbol ?? null),
      now,
      then: { priceUsd: item.priceThenUsd, at: item.thenAt },
      changePct: item.changePct,
    }
  })
  const known = new Set(rows.map((row) => row.key))
  for (const [key, token] of byKey) {
    if (known.has(key) || token.priceUsd === null) continue
    rows.push({
      key,
      symbol: assetLabel(chain, token.asset, token.symbol),
      now: token,
      then: null,
      changePct: null,
    })
  }
  return rows
}

export const PriceChangesBlock = (props: Props) => {
  const { chain } = props
  const rows = buildRows(props)

  return (
    <BlockCard
      footer={
        rows.length > 0 ? (
          <p className={s.hint}>{PriceChangesCopyDictionary.note}</p>
        ) : null
      }
      title={PriceChangesCopyDictionary.title}
    >
      {rows.length === 0 ? (
        <p className={s.hint}>{PriceChangesCopyDictionary.empty}</p>
      ) : (
        <ul className={s.list}>
          {rows.map((row) => (
            <li key={row.key}>
              <ListRow
                avatar={
                  <TokenIcon
                    symbol={row.symbol}
                    token={{ chain, id: row.key }}
                  />
                }
                primaryValue={
                  <span className={cn(s.change, changeTone(row.changePct))}>
                    {row.changePct === null
                      ? PriceChangesCopyDictionary.dash
                      : formatSignedPercent(row.changePct)}
                  </span>
                }
                secondaryValue={timeText(row)}
                subtitle={`${priceText(row.then?.priceUsd)} → ${priceText(row.now?.priceUsd)}`}
                title={row.symbol}
              />
            </li>
          ))}
        </ul>
      )}
    </BlockCard>
  )
}
