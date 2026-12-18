import { browser } from 'wxt/browser'
import { z } from 'zod'

import { StorageKeys } from '@/shared/lib/messaging/storageKeys'

import { unlockVault, WrongPasswordError } from './crypto'
import { readVault } from './store'

export class UnlockCooldownError extends Error {
  constructor(seconds: number) {
    super(`Too many attempts. Try again in ${seconds} seconds.`)
  }
}

const attempts = z.object({
  salt: z.string(),
  failures: z.number().int().min(1).max(10),
  until: z.number().int().nonnegative(),
})
const field = StorageKeys.vaultUnlockAttempts

// Same-origin Web Locks serialize side panels and popups. Persist an attempt
// before derivation so closing a window mid-unlock cannot cancel the charge.
export const unlockStoredVault = (password: string) =>
  navigator.locks.request('waillet-vault-unlock', async () => {
    const vault = await readVault()
    if (!vault) throw new Error('No wallet to unlock')
    const data = (await browser.storage.local.get(field))[field]
    const stored = attempts.optional().parse(data)
    const previous = stored?.salt === vault.salt ? stored : undefined
    const now = Date.now()
    if (previous && previous.until > now) {
      throw new UnlockCooldownError(Math.ceil((previous.until - now) / 1000))
    }
    const failures = Math.min(10, (previous?.failures ?? 0) + 1)
    const seconds = failures < 5 ? 0 : Math.min(900, 30 * 2 ** (failures - 5))
    await browser.storage.local.set({
      [field]: { salt: vault.salt, failures, until: now + seconds * 1000 },
    })
    try {
      const { key } = await unlockVault(vault, password)
      await browser.storage.local.remove(field)
      return key
    } catch (error) {
      if (seconds && error instanceof WrongPasswordError)
        throw new UnlockCooldownError(seconds)
      throw error
    }
  })
