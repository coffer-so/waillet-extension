import { useQuery } from '@tanstack/react-query'

import { getChainAdapter } from '@/shared/chains'
import type { ChainId } from '@/shared/types/chain'

export const useBalances = (chain: ChainId, address: string | null) => {
  const query = useQuery({
    queryKey: ['balances', chain, address],
    queryFn: () => {
      if (!address) throw new Error('No address for this chain')
      return getChainAdapter(chain).getBalances(address)
    },
    enabled: Boolean(address),
  })

  return {
    data: query.data ?? null,
    loading: query.isPending && Boolean(address),
    error: query.error,
    refetching: query.isFetching,
    refetch: query.refetch,
  }
}
