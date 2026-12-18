import { useQuery } from '@tanstack/react-query'

import { sendToBackground } from '@/shared/lib/messaging/channels'
import {
  Channel,
  parsePendingDappRequest,
} from '@/shared/lib/messaging/protocol'
import type {
  ApprovalGetReply,
  ApprovalMessage,
} from '@/shared/lib/messaging/protocol'

const readPendingRequest = async (id: string) => {
  const message: ApprovalMessage = { op: 'get', id }
  const reply = await sendToBackground<ApprovalGetReply | undefined>(
    Channel.approval,
    message
  )
  return parsePendingDappRequest(reply?.request)
}

export const usePendingRequest = (
  requestId: string | undefined,
  enabled: boolean
) => {
  const query = useQuery({
    queryKey: ['approval', requestId],
    queryFn: () => readPendingRequest(requestId ?? ''),
    enabled: enabled && Boolean(requestId),
    staleTime: Infinity,
    gcTime: Infinity,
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
