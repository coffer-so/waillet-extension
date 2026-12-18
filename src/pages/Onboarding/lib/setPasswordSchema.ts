import { z } from 'zod'

import { OnboardingCopyDictionary } from './OnboardingCopyDictionary'

const MIN_PASSWORD_LENGTH = 8

export const setPasswordSchema = z
  .object({
    password: z
      .string()
      .min(MIN_PASSWORD_LENGTH, OnboardingCopyDictionary.passwordTooShort),
    confirm: z.string(),
  })
  .refine((values) => values.password === values.confirm, {
    message: OnboardingCopyDictionary.passwordMismatch,
    path: ['confirm'],
  })

export type SetPasswordValues = z.infer<typeof setPasswordSchema>
