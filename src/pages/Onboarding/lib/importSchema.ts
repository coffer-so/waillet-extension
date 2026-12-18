import { z } from 'zod'

import { validateMnemonic } from '@/shared/lib/keyring/mnemonic'

import { OnboardingCopyDictionary } from './OnboardingCopyDictionary'

const normalizePhrase = (value: string) =>
  value.trim().toLowerCase().split(/\s+/).join(' ')

export const importSchema = z.object({
  phrase: z
    .string()
    .transform(normalizePhrase)
    .refine(validateMnemonic, OnboardingCopyDictionary.phraseInvalid),
})

export type ImportInput = z.input<typeof importSchema>
