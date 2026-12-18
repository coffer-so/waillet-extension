import { browser } from 'wxt/browser'
import { z } from 'zod'

import { StorageKeys } from '@/shared/lib/messaging/storageKeys'
import type { WalletAddresses } from '@/shared/types/chain'

import type { LockedVault } from './crypto'
import { lockedVaultSchema, readVault } from './store'

// The active wallet keeps the legacy `vault` and `addresses` keys, so the
// background and existing installs read it unchanged. Other wallets are parked
// as their own ciphertext under `walletProfiles`. A profile id is its vault
// salt: random, public and unique per encrypted vault.
export type WalletProfile = {
  id: string
  addresses: WalletAddresses | null
  active: boolean
}

type Parked = { vault: LockedVault; addresses: WalletAddresses | null }

export class ProfileChangedError extends Error {
  override name = 'ProfileChangedError'
  constructor(message = 'Wallets changed in another window') {
    super(message)
  }
}

export class DuplicateProfileError extends Error {
  override name = 'DuplicateProfileError'
  constructor(message = 'This wallet is already added') {
    super(message)
  }
}

export const VAULT_LOCK = 'waillet-vault-unlock'
const NAMES_LOCK = 'waillet-account-names'

const addressesSchema = z.object({
  solana: z.string().min(1),
  avalanche: z.custom<`0x${string}`>(
    (value) => typeof value === 'string' && value.startsWith('0x')
  ),
})
const parkedSchema = z.object({
  vault: lockedVaultSchema,
  // A missing public cache must never discard an encrypted legacy wallet.
  addresses: addressesSchema.nullable().default(null).catch(null),
})

const withLock = <T>(name: string, run: () => Promise<T>): Promise<T> =>
  navigator.locks ? navigator.locks.request(name, run) : run()

export const withVaultLock = <T>(run: () => Promise<T>) =>
  withLock(VAULT_LOCK, run)

const readAddresses = async () => {
  const value: unknown = (
    await browser.storage.local.get(StorageKeys.addresses)
  )[StorageKeys.addresses]
  const parsed = addressesSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}

const readParked = async (): Promise<Parked[]> => {
  const value: unknown = (
    await browser.storage.local.get(StorageKeys.walletProfiles)
  )[StorageKeys.walletProfiles]
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  return value.flatMap((item) => {
    const parsed = parkedSchema.safeParse(item)
    if (!parsed.success || seen.has(parsed.data.vault.salt)) return []
    seen.add(parsed.data.vault.salt)
    return [parsed.data]
  })
}

export const listProfiles = async (): Promise<WalletProfile[]> => {
  const [vault, addresses, parked] = await Promise.all([
    readVault(),
    readAddresses(),
    readParked(),
  ])
  const list: WalletProfile[] = parked.map((item) => ({
    id: item.vault.salt,
    addresses: item.addresses,
    active: false,
  }))
  if (vault) list.unshift({ id: vault.salt, addresses, active: true })
  return list
}

export const hasParkedProfiles = async () => (await readParked()).length > 0

// One storage.set call per change so every window sees a single consistent
// transition. A new lock epoch revokes every page session.
const commit = async (
  active: Parked | null,
  parked: Parked[],
  extra: Record<string, unknown> = {}
) => {
  const set: Record<string, unknown> = {
    ...extra,
    [StorageKeys.walletProfiles]: parked,
    [StorageKeys.lockEpoch]: crypto.randomUUID(),
  }
  if (active) {
    set[StorageKeys.vault] = active.vault
    if (active.addresses) set[StorageKeys.addresses] = active.addresses
  }
  await browser.storage.local.set(set)
  const remove: string[] = []
  if (!active) remove.push(StorageKeys.vault, StorageKeys.addresses)
  else if (!active.addresses) remove.push(StorageKeys.addresses)
  if (!parked.length) remove.push(StorageKeys.walletProfiles)
  if (remove.length) await browser.storage.local.remove(remove)
}

const readActive = async (): Promise<Parked | null> => {
  const vault = await readVault()
  return vault ? { vault, addresses: await readAddresses() } : null
}

const forgetName = (solana: string | undefined) =>
  solana
    ? withLock(NAMES_LOCK, async () => {
        const key = StorageKeys.accountName
        const value: unknown = (await browser.storage.local.get(key))[key]
        if (typeof value !== 'object' || value === null || Array.isArray(value))
          return
        const names = { ...(value as Record<string, unknown>) }
        if (!(solana in names)) return
        delete names[solana]
        if (Object.keys(names).length)
          await browser.storage.local.set({ [key]: names })
        else await browser.storage.local.remove(key)
      })
    : Promise.resolve()

// Activate a parked wallet; the current one is parked with its ciphertext.
export const switchProfile = (id: string) =>
  withVaultLock(async () => {
    const active = await readActive()
    if (active?.vault.salt === id) return
    const parked = await readParked()
    const target = parked.find((item) => item.vault.salt === id)
    if (!target) throw new ProfileChangedError()
    const rest = parked.filter((item) => item !== target)
    await commit(target, active ? [...rest, active] : rest)
  })

// Park the active wallet so onboarding can add another one.
export const parkActiveProfile = () =>
  withVaultLock(async () => {
    const active = await readActive()
    if (!active) return
    await commit(null, [...(await readParked()), active])
  })

// Leave onboarding without adding: restore the most recently parked wallet.
export const restoreParkedProfile = () =>
  withVaultLock(async () => {
    if (await readVault()) return
    const parked = await readParked()
    const target = parked.at(-1)
    if (!target) throw new ProfileChangedError()
    await commit(target, parked.slice(0, -1))
  })

// Remove one wallet. Removing the active one activates the next parked wallet
// (locked) or leaves no wallet. Returns how many wallets remain.
export const removeProfile = (id: string) =>
  withVaultLock(async () => {
    const active = await readActive()
    const parked = await readParked()
    let removed: Parked | undefined
    if (active?.vault.salt === id) {
      removed = active
      const [next, ...rest] = parked
      await commit(next ?? null, rest)
    } else {
      removed = parked.find((item) => item.vault.salt === id)
      if (!removed) throw new ProfileChangedError()
      await commit(
        active,
        parked.filter((item) => item !== removed)
      )
    }
    await forgetUnlockAttempts(id)
    await forgetName(removed.addresses?.solana)
    return (active ? 1 : 0) + parked.length - 1
  })

// Store a newly created vault as the active wallet. Refuses to overwrite a
// wallet another window activated meanwhile, and a duplicate of a parked one.
export const addProfile = (vault: LockedVault, solana: string) =>
  withVaultLock(async () => {
    if (await readVault()) throw new ProfileChangedError()
    const parked = await readParked()
    if (parked.some((item) => item.addresses?.solana === solana))
      throw new DuplicateProfileError()
    // A ciphertext alone cannot establish that the mnemonic differs. Keep
    // the original recoverable via cancel/switch until it has been unlocked.
    if (parked.some((item) => !item.addresses))
      throw new ProfileChangedError(
        'Unlock the existing wallet before adding another wallet'
      )
    await browser.storage.local.set({ [StorageKeys.vault]: vault })
  })

export const forgetUnlockAttempts = async (salt: string) => {
  const key = StorageKeys.vaultUnlockAttempts
  const value: unknown = (await browser.storage.local.get(key))[key]
  if (typeof value !== 'object' || value === null) return
  const record = value as Record<string, unknown>
  const next = { ...record }
  if (record.salt === salt) {
    await browser.storage.local.remove(key)
    return
  }
  if (!(salt in next)) return
  delete next[salt]
  if (Object.keys(next).length) await browser.storage.local.set({ [key]: next })
  else await browser.storage.local.remove(key)
}
