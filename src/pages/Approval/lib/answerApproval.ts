import { sendToBackground } from '@/shared/lib/messaging/channels'
import { Channel } from '@/shared/lib/messaging/protocol'
import type {
  ApprovalAnswerReply,
  ApprovalMessage,
} from '@/shared/lib/messaging/protocol'

import type { ApprovalOutcome } from '../constants'

export const answerApproval = (id: string, outcome: ApprovalOutcome) => {
  const message: ApprovalMessage = { op: 'answer', id, ...outcome }
  return sendToBackground<ApprovalAnswerReply>(Channel.approval, message)
}
