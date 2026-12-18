import type { WalletUiBlockOf } from '@/shared/lib/walletUi'
import type { ChainId } from '@/shared/types/chain'
import { Badge } from '@/shared/ui/Badge'
import { ListRow } from '@/shared/ui/ListRow'
import { TokenIcon } from '@/shared/ui/TokenIcon'

import { formatBps, formatDecimal } from '../../../lib/displayFormat'
import { BlockCard } from '../../BlockCard'

import s from './QuotesBlock.module.scss'

type Props = {
  block: WalletUiBlockOf<'quotes'>
  chain: ChainId
}

type Protocol = WalletUiBlockOf<'quotes'>['routes'][number]['protocol']

const QuotesCopyDictionary = {
  title: 'Quote',
  best: 'Best',
  minimum: 'Min',
  noRoute: 'No quote',
  empty: 'No quote available',
  slippage: 'Slippage',
  note: 'A quote is not a swap. Nothing is signed or sent.',
  dash: '—',
} as const satisfies Record<string, string>

const ProtocolDictionary = {
  coffer: 'Coffer',
  jupiter: 'Jupiter',
} as const satisfies Record<Protocol, string>

const PROTOCOLS = ['coffer', 'jupiter'] as const satisfies readonly Protocol[]

const toScaled = (value: string, scale: number) => {
  const [whole = '0', fraction = ''] = value.split('.')
  return BigInt(`${whole}${fraction.padEnd(scale, '0')}`)
}

const bestProtocol = (routes: WalletUiBlockOf<'quotes'>['routes']) => {
  if (routes.length < 2) return null
  const scale = Math.max(
    ...routes.map((route) => route.expected.split('.')[1]?.length ?? 0)
  )
  const [first, ...rest] = routes
  if (!first) return null
  return rest.reduce(
    (best, route) =>
      toScaled(route.expected, scale) > toScaled(best.expected, scale)
        ? route
        : best,
    first
  ).protocol
}

export const QuotesBlock = (props: Props) => {
  const { block } = props
  const best = bestProtocol(block.routes)
  const title = `${QuotesCopyDictionary.title} · ${formatDecimal(block.amount)} ${block.input} → ${block.output}`

  return (
    <BlockCard
      footer={
        <p className={s.hint}>
          {`${QuotesCopyDictionary.slippage} ${formatBps(block.slippageBps)} · ${QuotesCopyDictionary.note}`}
        </p>
      }
      title={title}
    >
      {block.routes.length === 0 ? (
        <p className={s.hint}>{QuotesCopyDictionary.empty}</p>
      ) : (
        <ul className={s.list}>
          {PROTOCOLS.map((protocol) => {
            const route = block.routes.find(
              (item) => item.protocol === protocol
            )
            const label = ProtocolDictionary[protocol]
            return (
              <li key={protocol}>
                <ListRow
                  avatar={<TokenIcon symbol={label} />}
                  badge={
                    best === protocol ? (
                      <Badge tone="positive">{QuotesCopyDictionary.best}</Badge>
                    ) : null
                  }
                  primaryValue={
                    route
                      ? `${formatDecimal(route.expected)} ${block.output}`
                      : QuotesCopyDictionary.dash
                  }
                  secondaryValue={
                    route
                      ? `${QuotesCopyDictionary.minimum} ${formatDecimal(route.minimum)}`
                      : QuotesCopyDictionary.noRoute
                  }
                  title={label}
                />
              </li>
            )
          })}
        </ul>
      )}
    </BlockCard>
  )
}
