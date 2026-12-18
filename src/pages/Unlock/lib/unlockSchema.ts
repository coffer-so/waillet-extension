import { z } from 'zod'

import { UnlockCopyDictionary } from './UnlockCopyDictionary'

export const unlockSchema = z.object({
  password: z.string().min(1, UnlockCopyDictionary.passwordRequired),
})
