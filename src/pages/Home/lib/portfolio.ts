import { priceKey } from '@/shared/api/queries/prices'
import type { PriceMap } from '@/shared/api/queries/prices'
import type { BalancesResult, TokenBalance } from '@/shared/types/chain'
import { formatRawAmount } from '@/shared/utils/amount'

export type PortfolioSummary = {
  total: number
  change: number
  changePercent: number
}

export const okBalances = (result: BalancesResult | null): TokenBalance[] =>
  result?.status === 'ok' ? result.balances : []

export const tokenUsdValue = (
  balance: TokenBalance,
  prices: PriceMap | null
): number | null => {
  const price = prices?.[priceKey(balance)]
  if (!price) return null
  return Number(formatRawAmount(balance.raw, balance.decimals)) * price.usd
}

const changeOf = (value: number, changePercent: number | null) =>
  changePercent === null || changePercent <= -100
    ? 0
    : (value * changePercent) / (100 + changePercent)

export const summarizePortfolio = (
  balances: TokenBalance[],
  prices: PriceMap
): PortfolioSummary => {
  const { total, change } = balances.reduce(
    (sum, balance) => {
      const value = tokenUsdValue(balance, prices)
      if (value === null) return sum
      const price = prices[priceKey(balance)]
      return {
        total: sum.total + value,
        change: sum.change + changeOf(value, price?.change24h ?? null),
      }
    },
    { total: 0, change: 0 }
  )
  const previous = total - change
  return {
    total,
    change,
    changePercent: previous > 0 ? (change / previous) * 100 : 0,
  }
}
