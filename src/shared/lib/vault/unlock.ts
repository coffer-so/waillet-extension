import { browser } from 'wxt/browser'
import { z } from 'zod'

import { StorageKeys } from '@/shared/lib/messaging/storageKeys'

import { unlockVault, WrongPasswordError } from './crypto'
import { withVaultLock } from './profiles'
import { readVault } from './store'

export class UnlockCooldownError extends Error {
  constructor(seconds: number) {
    super(`Too many attempts. Try again in ${seconds} seconds.`)
  }
}

const attempt = z.object({
  failures: z.number().int().min(1).max(10),
  until: z.number().int().nonnegative(),
})
const legacy = attempt.extend({ salt: z.string() })

const field = StorageKeys.vaultUnlockAttempts

// Attempts are kept per vault salt, so switching wallets cannot reset the
// backoff of another wallet. The legacy single-record shape is still read.
const readAttempts = async (): Promise<
  Record<string, z.infer<typeof attempt>>
> => {
  const data: unknown = (await browser.storage.local.get(field))[field]
  const old = legacy.safeParse(data)
  if (old.success) {
    const { salt, ...rest } = old.data
    return { [salt]: rest }
  }
  const parsed = z.record(z.string(), attempt).safeParse(data)
  return parsed.success ? parsed.data : {}
}

const writeAttempts = (all: Record<string, z.infer<typeof attempt>>) =>
  Object.keys(all).length
    ? browser.storage.local.set({ [field]: all })
    : browser.storage.local.remove(field)

// Same-origin Web Locks serialize side panels and popups. Persist an attempt
// before derivation so closing a window mid-unlock cannot cancel the charge.
// `stash` runs under the same lock as wallet switches, so the key is bound to
// the session before any other window can change the active wallet.
export const unlockStoredVault = (
  password: string,
  stash?: (key: CryptoKey) => Promise<void>
) =>
  withVaultLock(async () => {
    const vault = await readVault()
    if (!vault) throw new Error('No wallet to unlock')
    const all = await readAttempts()
    const previous = all[vault.salt]
    const now = Date.now()
    if (previous && previous.until > now) {
      throw new UnlockCooldownError(Math.ceil((previous.until - now) / 1000))
    }
    const failures = Math.min(10, (previous?.failures ?? 0) + 1)
    const seconds = failures < 5 ? 0 : Math.min(900, 30 * 2 ** (failures - 5))
    all[vault.salt] = { failures, until: now + seconds * 1000 }
    await writeAttempts(all)
    try {
      const { key } = await unlockVault(vault, password)
      const fresh = await readAttempts()
      delete fresh[vault.salt]
      await writeAttempts(fresh)
      await stash?.(key)
      return key
    } catch (error) {
      if (seconds && error instanceof WrongPasswordError)
        throw new UnlockCooldownError(seconds)
      throw error
    }
  })
