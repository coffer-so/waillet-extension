import type { ComponentProps } from 'react'

import type {
  AvalancheSources,
  SolanaSources,
  WalletUiBlockOf,
} from '@/shared/lib/walletUi'
import type { ChainId } from '@/shared/types/chain'
import { SummaryList } from '@/shared/ui/SummaryList'
import { shortenAddress } from '@/shared/utils/format'

import {
  formatDecimal,
  formatRawToken,
  formatUsd8,
  formatUsdNumber,
} from '../../../lib/displayFormat'
import { BlockCard } from '../../BlockCard'

import s from './PositionsBlock.module.scss'

type Props = {
  block: WalletUiBlockOf<'positions'>
  chain: ChainId
}

type Rows = ComponentProps<typeof SummaryList>['items']

type StakeState = NonNullable<
  SolanaSources['staking']
>['items'][number]['state']

type Section = { title: string; rows: Rows; note?: string }

const PositionsCopyDictionary = {
  title: 'Positions',
  protocols: 'Protocols',
  staking: 'Staking',
  coffer: 'Coffer',
  kamino: 'Kamino',
  kaminoDeposits: 'Kamino deposits',
  kaminoDebt: 'Kamino debt',
  indexed: 'Other protocols',
  aave: 'Aave V3',
  collateral: 'Aave collateral',
  debt: 'Aave debt',
  available: 'Aave available to borrow',
  health: 'Aave health factor',
  uniswap: 'Uniswap V3 positions',
  uniswapNote: 'NFT ownership alone does not mean active liquidity.',
  none: 'None',
  unavailableHint: 'Positions are unavailable right now.',
  excluded: 'Not included in the token total.',
  initialized: 'Initialized',
  delegated: 'Delegated',
  dash: '—',
} as const satisfies Record<string, string>

const SOL_DECIMALS = 9
const HEALTH_WARNING = 1.5
const HEALTH_DANGER = 1.1

const StakeStateDictionary = {
  initialized: PositionsCopyDictionary.initialized,
  delegated: PositionsCopyDictionary.delegated,
} as const satisfies Record<StakeState, string>

const usdOrDash = (value: number | null) =>
  value === null ? PositionsCopyDictionary.dash : formatUsdNumber(value)

const countLabel = (count: number, noun: string) =>
  `${count} ${count === 1 ? noun : `${noun}s`}`

const isSolanaSources = (
  sources: SolanaSources | AvalancheSources
): sources is SolanaSources => 'coffer' in sources

const solanaSections = (sources: SolanaSources): Section[] => {
  const { coffer, kamino, staking, indexed } = sources
  const protocols: Rows = []

  if (coffer === null) {
    protocols.push({
      label: PositionsCopyDictionary.coffer,
      value: PositionsCopyDictionary.dash,
    })
  } else {
    protocols.push({
      label: `${PositionsCopyDictionary.coffer} · ${countLabel(coffer.count, 'position')}`,
      value: formatUsdNumber(coffer.usd),
    })
    for (const item of coffer.items)
      protocols.push({ label: item.label, value: usdOrDash(item.valueUsd) })
  }

  if (kamino === null) {
    protocols.push({
      label: PositionsCopyDictionary.kamino,
      value: PositionsCopyDictionary.dash,
    })
  } else if (kamino.count === 0) {
    protocols.push({
      label: PositionsCopyDictionary.kamino,
      value: PositionsCopyDictionary.none,
    })
  } else {
    protocols.push(
      {
        label: PositionsCopyDictionary.kaminoDeposits,
        value: usdOrDash(kamino.depositsUsd),
      },
      {
        label: PositionsCopyDictionary.kaminoDebt,
        value: usdOrDash(kamino.debtUsd),
      }
    )
  }

  if (indexed === null) {
    protocols.push({
      label: PositionsCopyDictionary.indexed,
      value: PositionsCopyDictionary.dash,
    })
  } else {
    for (const item of indexed.items)
      protocols.push({
        label: `${item.platformId} · ${item.type}`,
        value: usdOrDash(item.valueUsd),
      })
  }

  const stakes: Rows =
    staking === null
      ? [
          {
            label: PositionsCopyDictionary.staking,
            value: PositionsCopyDictionary.dash,
          },
        ]
      : staking.items.length === 0
        ? [
            {
              label: PositionsCopyDictionary.staking,
              value: PositionsCopyDictionary.none,
            },
          ]
        : staking.items.map((stake) => ({
            label: `${shortenAddress(stake.account)} · ${StakeStateDictionary[stake.state]}`,
            value: `${formatRawToken(stake.lamports, SOL_DECIMALS)} SOL`,
          }))

  return [
    { title: PositionsCopyDictionary.protocols, rows: protocols },
    { title: PositionsCopyDictionary.staking, rows: stakes },
  ]
}

const healthTone = (healthFactor: string) => {
  const value = Number(healthFactor)
  if (value < HEALTH_DANGER) return 'negative'
  if (value < HEALTH_WARNING) return 'warning'
  return 'default'
}

const avalancheSections = (sources: AvalancheSources): Section[] => {
  const { aave, uniswapNfts } = sources
  const rows: Rows =
    aave === null
      ? [
          {
            label: PositionsCopyDictionary.aave,
            value: PositionsCopyDictionary.dash,
          },
        ]
      : [
          {
            label: PositionsCopyDictionary.collateral,
            value: formatUsd8(aave.collateralUsd8),
          },
          {
            label: PositionsCopyDictionary.debt,
            value: formatUsd8(aave.debtUsd8),
          },
          {
            label: PositionsCopyDictionary.available,
            value: formatUsd8(aave.availableUsd8),
          },
          aave.healthFactor === null
            ? {
                label: PositionsCopyDictionary.health,
                value: PositionsCopyDictionary.dash,
              }
            : {
                label: PositionsCopyDictionary.health,
                value: formatDecimal(aave.healthFactor),
                tone: healthTone(aave.healthFactor),
              },
        ]
  rows.push({
    label: PositionsCopyDictionary.uniswap,
    value:
      uniswapNfts === null
        ? PositionsCopyDictionary.dash
        : countLabel(Number(uniswapNfts), 'NFT'),
  })
  return [
    {
      title: PositionsCopyDictionary.protocols,
      rows,
      note:
        uniswapNfts !== null && uniswapNfts !== '0'
          ? PositionsCopyDictionary.uniswapNote
          : undefined,
    },
  ]
}

const isUnavailable = (sources: SolanaSources | AvalancheSources) =>
  Object.values(sources).every((source) => source === null)

export const PositionsBlock = (props: Props) => {
  const { block } = props
  const { sources } = block

  if (isUnavailable(sources)) {
    return (
      <BlockCard title={PositionsCopyDictionary.title}>
        <p className={s.note}>{PositionsCopyDictionary.unavailableHint}</p>
      </BlockCard>
    )
  }

  const sections = isSolanaSources(sources)
    ? solanaSections(sources)
    : avalancheSections(sources)

  return (
    <BlockCard
      footer={<p className={s.note}>{PositionsCopyDictionary.excluded}</p>}
      title={PositionsCopyDictionary.title}
    >
      {sections.map((section) => (
        <section key={section.title} className={s.section}>
          <h4 className={s.heading}>{section.title}</h4>
          <SummaryList items={section.rows} />
          {section.note && <p className={s.note}>{section.note}</p>}
        </section>
      ))}
    </BlockCard>
  )
}
