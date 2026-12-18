import { useEffect, useState } from 'react'

import { useQuery } from '@tanstack/react-query'

import { useSession } from '@/providers/SessionProvider'
import { getChainAdapter } from '@/shared/chains'
import { REVIEW_TTL_MS } from '@/shared/types/review'
import type { SignRequest } from '@/shared/types/review'

import { requestChain } from '../lib/requestChain'
import { requestKey } from '../lib/requestKey'

export const useReview = (request: SignRequest, paused: boolean) => {
  const { addresses } = useSession()
  const chain = requestChain(request)
  const owner = addresses?.[chain] ?? null
  const query = useQuery({
    queryKey: ['review', chain, owner, ...requestKey(request)],
    queryFn: () => getChainAdapter(chain).review(request, owner ?? ''),
    enabled: owner !== null,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    structuralSharing: false,
  })
  const { data, isFetching, error, refetch } = query
  const reviewedAt = data?.reviewedAt ?? null
  const [expiredAt, setExpiredAt] = useState<number | null>(null)

  useEffect(() => {
    if (reviewedAt === null || paused) return
    const delay = Math.max(0, reviewedAt + REVIEW_TTL_MS - Date.now())
    const timer = setTimeout(() => {
      setExpiredAt(reviewedAt)
      void refetch()
    }, delay)
    return () => clearTimeout(timer)
  }, [reviewedAt, paused, refetch])

  return {
    data: data ?? null,
    loading: isFetching,
    error: error ?? null,
    fresh: reviewedAt !== null && !isFetching && expiredAt !== reviewedAt,
    refresh: refetch,
  }
}
