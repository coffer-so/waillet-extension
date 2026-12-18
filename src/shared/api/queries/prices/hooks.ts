import { useQuery } from '@tanstack/react-query'

import type { TokenRef } from '@/shared/types/chain'

import { PRICES_REFETCH_MS, PriceQueryKeys } from './constants'

import { getPrices, priceKey, priceSourceFor } from './index'

export const usePricesQuery = (tokens: Pick<TokenRef, 'chain' | 'id'>[]) => {
  const keys = [
    ...new Set(tokens.filter((token) => priceSourceFor(token)).map(priceKey)),
  ].sort()
  const enabled = keys.length > 0
  const query = useQuery({
    queryKey: PriceQueryKeys.prices(keys),
    queryFn: () => getPrices(tokens),
    enabled,
    refetchInterval: PRICES_REFETCH_MS,
  })

  return {
    data: query.data ?? null,
    loading: enabled && query.isPending,
    fetching: enabled && query.isFetching,
    error: query.error,
  }
}
