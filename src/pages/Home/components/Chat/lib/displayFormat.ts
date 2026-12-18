import dayjs from 'dayjs'

import type { ChainId } from '@/shared/types/chain'
import { formatTokenAmount, shortenAddress } from '@/shared/utils/format'

const NativeSymbolDictionary = {
  solana: 'SOL',
  avalanche: 'AVAX',
} as const satisfies Record<ChainId, string>

const PRICE_SIGNIFICANT_DIGITS = 4
const CENT_DIGITS = 2
const USD8_DECIMALS = 8

const groupThousands = (whole: string) =>
  whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')

const compactUsd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
})

const plainUsd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const percent = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export const nativeSymbol = (chain: ChainId) => NativeSymbolDictionary[chain]

export const formatDollars = (dollars: string) => {
  const [whole = '0', cents = '00'] = dollars.split('.')
  return `$${groupThousands(whole)}.${cents}`
}

const trimFraction = (fraction: string) => fraction.replace(/0+$/, '')

export const formatDecimal = (value: string) => {
  const [whole = '0', fraction = ''] = value.split('.')
  const trimmed = trimFraction(fraction)
  return trimmed ? `${groupThousands(whole)}.${trimmed}` : groupThousands(whole)
}

const significantFraction = (fraction: string) => {
  const leading = fraction.length - fraction.replace(/^0+/, '').length
  return fraction.slice(0, leading + PRICE_SIGNIFICANT_DIGITS)
}

export const formatPriceUsd = (price: string) => {
  const [whole = '0', fraction = ''] = price.split('.')
  if (whole !== '0') {
    const cents = trimFraction(fraction.slice(0, CENT_DIGITS))
    return cents
      ? `$${groupThousands(whole)}.${cents.padEnd(CENT_DIGITS, '0')}`
      : `$${groupThousands(whole)}`
  }
  const shown = trimFraction(significantFraction(fraction))
  return shown ? `$0.${shown}` : '$0'
}

export const formatUsd8 = (units: string) =>
  `$${formatTokenAmount(BigInt(units), USD8_DECIMALS, CENT_DIGITS)}`

export const formatUsdNumber = (value: number) => plainUsd.format(value)

export const formatCompactUsd = (value: number) => compactUsd.format(value)

export const formatSignedPercent = (value: number) => {
  const sign = value > 0 ? '+' : value < 0 ? '-' : ''
  return `${sign}${percent.format(Math.abs(value))}%`
}

export const formatPercent = (value: number) => `${percent.format(value)}%`

export const formatBps = (bps: number) => formatPercent(bps / 100)

export const formatRawToken = (amount: string, decimals: number) =>
  formatTokenAmount(BigInt(amount), decimals)

export const formatUnixTime = (seconds: number) =>
  dayjs.unix(seconds).format('MMM D, HH:mm')

export const assetLabel = (
  chain: ChainId,
  asset: string | null,
  symbol: string | null
) => {
  if (symbol) return symbol
  if (asset === null) return nativeSymbol(chain)
  return chain === 'avalanche'
    ? shortenAddress(asset, 6, 4)
    : shortenAddress(asset)
}

export const assetKey = (chain: ChainId, asset: string | null) => {
  if (asset === null) return 'native'
  return chain === 'avalanche' ? asset.toLowerCase() : asset
}
