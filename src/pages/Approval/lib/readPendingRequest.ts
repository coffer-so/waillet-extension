import { sendToBackground } from '@/shared/lib/messaging/channels'
import {
  Channel,
  parsePendingDappRequest,
} from '@/shared/lib/messaging/protocol'
import type {
  ApprovalGetReply,
  ApprovalMessage,
} from '@/shared/lib/messaging/protocol'

export const readPendingRequest = async (id: string) => {
  const message: ApprovalMessage = { op: 'get', id }
  const reply = await sendToBackground<ApprovalGetReply | undefined>(
    Channel.approval,
    message
  )
  return parsePendingDappRequest(reply?.request)
}
