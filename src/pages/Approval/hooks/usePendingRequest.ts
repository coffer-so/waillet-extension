import { useQuery } from '@tanstack/react-query'

import { readPendingRequest } from '../lib/readPendingRequest'

export const usePendingRequest = (
  requestId: string | undefined,
  enabled: boolean
) => {
  const query = useQuery({
    queryKey: ['approval', requestId],
    queryFn: () => readPendingRequest(requestId ?? ''),
    enabled: enabled && Boolean(requestId),
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })

  return {
    data: query.data ?? null,
    loading: enabled && Boolean(requestId) && query.isPending,
    error: query.error,
  }
}
