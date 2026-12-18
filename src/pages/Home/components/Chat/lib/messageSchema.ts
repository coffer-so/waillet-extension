import { z } from 'zod'

import { MAX_MESSAGE_LENGTH } from '@/shared/api/queries/chat'

export const messageSchema = z.object({
  message: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
})

export type MessageValues = z.infer<typeof messageSchema>
