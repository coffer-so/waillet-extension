import { z } from 'zod'

import { strongPassword, passwordRule } from '@/shared/lib/vault/password'

import { OnboardingCopyDictionary } from './OnboardingCopyDictionary'

export const setPasswordSchema = z
  .object({
    password: z.string().refine(strongPassword, passwordRule),
    confirm: z.string(),
  })
  .refine((values) => values.password === values.confirm, {
    message: OnboardingCopyDictionary.passwordMismatch,
    path: ['confirm'],
  })

export type SetPasswordValues = z.infer<typeof setPasswordSchema>
