import type { WalletUiBlockOf } from '@/shared/lib/walletUi'
import type { ChainId } from '@/shared/types/chain'
import { Badge } from '@/shared/ui/Badge'
import { ListRow } from '@/shared/ui/ListRow'
import { TokenIcon } from '@/shared/ui/TokenIcon'

import {
  formatCompactUsd,
  formatPercent,
  formatUnixTime,
} from '../../../lib/displayFormat'
import { BlockCard } from '../../BlockCard'

import s from './OpportunitiesBlock.module.scss'

type Props = {
  block: WalletUiBlockOf<'opportunities'>
  chain: ChainId
}

type Category = WalletUiBlockOf<'opportunities'>['items'][number]['category']

const OpportunitiesCopyDictionary = {
  title: 'Yield comparison',
  empty: 'No data right now',
  held: 'Held',
  apy: 'APY',
  tvl: 'TVL',
  sampled: 'DefiLlama sample',
  risk: 'Yields are variable and may include incentives. They exclude price divergence, liquidation risk and gas. Not a recommendation.',
} as const satisfies Record<string, string>

const CategoryDictionary = {
  lending: 'Lending',
  dex: 'DEX pools',
} as const satisfies Record<Category, string>

const CATEGORIES = ['lending', 'dex'] as const satisfies readonly Category[]

export const OpportunitiesBlock = (props: Props) => {
  const { block } = props

  if (block.asOf === null || block.items.length === 0) {
    return (
      <BlockCard title={OpportunitiesCopyDictionary.title}>
        <p className={s.hint}>{OpportunitiesCopyDictionary.empty}</p>
      </BlockCard>
    )
  }

  const groups = CATEGORIES.map((category) => ({
    category,
    items: block.items.filter((item) => item.category === category),
  })).filter((group) => group.items.length > 0)

  return (
    <BlockCard
      footer={
        <>
          <p className={s.hint}>
            {`${OpportunitiesCopyDictionary.sampled} · ${formatUnixTime(block.asOf)}`}
          </p>
          <p className={s.hint}>{OpportunitiesCopyDictionary.risk}</p>
        </>
      }
      title={OpportunitiesCopyDictionary.title}
    >
      {groups.map((group) => (
        <section key={group.category} className={s.group}>
          <h4 className={s.heading}>{CategoryDictionary[group.category]}</h4>
          <ul className={s.list}>
            {group.items.map((item) => (
              <li key={item.pool}>
                <ListRow
                  avatar={<TokenIcon symbol={item.protocol} />}
                  badge={
                    item.held ? (
                      <Badge tone="positive">
                        {OpportunitiesCopyDictionary.held}
                      </Badge>
                    ) : null
                  }
                  primaryValue={`${formatPercent(item.apyPct)} ${OpportunitiesCopyDictionary.apy}`}
                  secondaryValue={`${OpportunitiesCopyDictionary.tvl} ${formatCompactUsd(item.tvlUsd)}`}
                  subtitle={item.symbol}
                  title={item.protocol}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </BlockCard>
  )
}
