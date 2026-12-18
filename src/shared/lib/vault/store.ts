import { browser } from 'wxt/browser'
import { z } from 'zod'

import { StorageKeys } from '@/shared/lib/messaging/storageKeys'

import type { LockedVault } from './crypto'

export const lockedVaultSchema = z.object({
  version: z.literal(1),
  kdf: z.literal('pbkdf2-sha256'),
  iterations: z.number().int().min(600_000),
  salt: z.string().min(1),
  iv: z.string().min(1),
  ciphertext: z.string().min(1),
})

export const readVault = async (): Promise<LockedVault | null> => {
  const stored = await browser.storage.local.get(StorageKeys.vault)
  const parsed = lockedVaultSchema.safeParse(stored[StorageKeys.vault])
  return parsed.success ? parsed.data : null
}

export const writeVault = async (vault: LockedVault): Promise<void> => {
  await browser.storage.local.set({ [StorageKeys.vault]: vault })
}

export const clearVault = async (): Promise<void> => {
  await browser.storage.local.remove(StorageKeys.vault)
}
