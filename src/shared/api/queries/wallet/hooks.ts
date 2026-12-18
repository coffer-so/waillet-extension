import { useQuery } from '@tanstack/react-query'

import { useAgent } from '@/providers/AgentProvider'

import { QueryKeys } from '../../queryKeys'

import { getWallet } from './index'

export const useWalletQuery = (address: string | null) => {
  const { ensureLogin } = useAgent()
  const query = useQuery({
    queryKey: QueryKeys.wallet(address ?? ''),
    queryFn: async () => {
      await ensureLogin()
      return getWallet()
    },
    enabled: address !== null,
  })
  return {
    data: query.data ?? null,
    loading: query.isLoading,
    error: query.error,
  }
}
