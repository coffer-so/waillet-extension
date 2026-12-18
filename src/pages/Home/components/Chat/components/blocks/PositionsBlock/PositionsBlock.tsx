import type { ComponentProps } from 'react'

import type {
  AvalancheSources,
  SolanaSources,
  WalletUiBlockOf,
} from '@/shared/lib/walletUi'
import type { ChainId } from '@/shared/types/chain'
import { SummaryList } from '@/shared/ui/SummaryList'
import { formatRawAmount } from '@/shared/utils/amount'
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
  kaminoDeposits: 'Kamino deposits',
  kaminoDebt: 'Kamino debt',
  collateral: 'Aave collateral',
  debt: 'Aave debt',
  available: 'Aave available to borrow',
  health: 'Aave health factor',
  uniswap: 'Uniswap V3 positions',
  uniswapNote: 'NFT ownership alone does not mean active liquidity.',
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

  if (coffer && (coffer.count > 0 || coffer.usd > 0)) {
    protocols.push({
      label: `${PositionsCopyDictionary.coffer} · ${countLabel(coffer.count, 'position')}`,
      value: formatUsdNumber(coffer.usd),
    })
    for (const item of coffer.items)
      if (item.valueUsd !== 0)
        protocols.push({ label: item.label, value: usdOrDash(item.valueUsd) })
  }

  if (kamino && (kamino.count || kamino.debtUsd || kamino.depositsUsd)) {
    if (kamino.depositsUsd !== 0)
      protocols.push({
        label: PositionsCopyDictionary.kaminoDeposits,
        value: usdOrDash(kamino.depositsUsd),
      })
    if (kamino.debtUsd !== 0)
      protocols.push({
        label: PositionsCopyDictionary.kaminoDebt,
        value: usdOrDash(kamino.debtUsd),
      })
  }

  for (const item of indexed?.items ?? [])
    if (item.valueUsd !== 0)
      protocols.push({
        label: `${item.platformId} · ${item.type}`,
        value: usdOrDash(item.valueUsd),
      })

  const stakes: Rows = (staking?.items ?? [])
    .filter((stake) => stake.lamports !== '0')
    .map((stake) => ({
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
  const { aave, aaveReserves, uniswapNfts } = sources
  const rows: Rows = []
  if (aaveReserves) {
    for (const asset of ['USDC', 'WAVAX'] as const) {
      const { supplied, borrowed, decimals } = aaveReserves[asset]
      if (supplied !== '0')
        rows.push({
          label: 'Aave supplied',
          value: `${formatRawAmount(BigInt(supplied), decimals)} ${asset}`,
        })
      if (borrowed !== '0')
        rows.push({
          label: 'Aave borrowed',
          value: `${formatRawAmount(BigInt(borrowed), decimals)} ${asset}`,
        })
    }
  }
  if (aave) {
    if (aave.collateralUsd8 !== '0')
      rows.push({
        label: PositionsCopyDictionary.collateral,
        value: formatUsd8(aave.collateralUsd8),
      })
    if (aave.debtUsd8 !== '0')
      rows.push({
        label: PositionsCopyDictionary.debt,
        value: formatUsd8(aave.debtUsd8),
      })
    if (aave.availableUsd8 !== '0')
      rows.push({
        label: PositionsCopyDictionary.available,
        value: formatUsd8(aave.availableUsd8),
      })
    if (aave.debtUsd8 !== '0' || aave.healthFactor !== null)
      rows.push({
        label: PositionsCopyDictionary.health,
        value:
          aave.healthFactor === null
            ? PositionsCopyDictionary.dash
            : formatDecimal(aave.healthFactor),
        tone:
          aave.healthFactor === null
            ? 'warning'
            : healthTone(aave.healthFactor),
      })
  }
  if (uniswapNfts !== null && uniswapNfts !== '0')
    rows.push({
      label: PositionsCopyDictionary.uniswap,
      value: countLabel(Number(uniswapNfts), 'NFT'),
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

  const sections = (
    isSolanaSources(sources)
      ? solanaSections(sources)
      : avalancheSections(sources)
  ).filter((section) => section.rows.length > 0)

  if (!sections.length) return null

  return (
    <BlockCard
      footer={
        isSolanaSources(sources) ? (
          <p className={s.note}>{PositionsCopyDictionary.excluded}</p>
        ) : undefined
      }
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
