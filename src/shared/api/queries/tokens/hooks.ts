import { useQuery } from '@tanstack/react-query'

import type { TokenRef } from '@/shared/types/chain'

import { TOKEN_ICON_STALE_MS, TokenQueryKeys } from './constants'

import { iconMintFor, loadTokenIcon } from './index'

export const useTokenIconQuery = (token: Pick<TokenRef, 'chain' | 'id'>) => {
  const mint = iconMintFor(token)
  const query = useQuery({
    queryKey: TokenQueryKeys.icon(mint ?? ''),
    queryFn: () => loadTokenIcon(mint as string),
    enabled: mint !== null,
    staleTime: TOKEN_ICON_STALE_MS,
    gcTime: TOKEN_ICON_STALE_MS,
    retry: 1,
  })

  return { data: query.data ?? null }
}
