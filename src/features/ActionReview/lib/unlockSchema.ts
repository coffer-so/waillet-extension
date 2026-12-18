import { z } from 'zod'

import { UnlockCopyDictionary } from '../constants'

export const unlockSchema = z.object({
  password: z.string().min(1, UnlockCopyDictionary.required),
})

export type UnlockValues = z.infer<typeof unlockSchema>
