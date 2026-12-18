import { priceKey, priceSourceFor } from '@/shared/api/queries/prices'
import { usePricesQuery } from '@/shared/api/queries/prices/hooks'
import type { WalletAddresses } from '@/shared/types/chain'

import { okBalances, summarizePortfolio } from './portfolio'
import { useBalances } from './useBalances'

export const usePortfolio = (addresses: WalletAddresses | null) => {
  const solana = useBalances('solana', addresses?.solana ?? null)
  const avalanche = useBalances('avalanche', addresses?.avalanche ?? null)
  const balances = [...okBalances(solana.data), ...okBalances(avalanche.data)]
  const prices = usePricesQuery(balances)
  const anyAvailable =
    solana.data?.status === 'ok' || avalanche.data?.status === 'ok'
  const balancesLoading = solana.loading || avalanche.loading
  const priceMap = prices.data ?? (prices.error ? null : {})
  const missingPrice = balances.some(
    (balance) =>
      priceSourceFor(balance) !== null &&
      priceMap?.[priceKey(balance)] === undefined
  )
  const loading =
    balancesLoading ||
    (anyAvailable && (prices.loading || (prices.fetching && missingPrice)))
  const summary =
    !loading && anyAvailable && priceMap
      ? summarizePortfolio(balances, priceMap)
      : null

  return {
    data: summary,
    prices: prices.data,
    loading,
    error: prices.error,
  }
}
