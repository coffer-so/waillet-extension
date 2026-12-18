import { browser } from 'wxt/browser'

import { StorageKeys } from '@/shared/lib/messaging/storageKeys'
import { TEST_ADDRESSES, TEST_MNEMONIC } from '@/test-utils/fakes'

import { lockVault, unlockVault } from './crypto'
import type { LockedVault } from './crypto'
import {
  addProfile,
  DuplicateProfileError,
  listProfiles,
  parkActiveProfile,
  ProfileChangedError,
  removeProfile,
  restoreParkedProfile,
  switchProfile,
} from './profiles'
import { readVault, writeVault } from './store'

const OTHER_MNEMONIC =
  'legal winner thank year wave sausage worth useful legal winner thank yellow'
const B = {
  solana: 'B-solana',
  avalanche: '0xb0000000000000000000000000000000000000b0' as const,
}

const all = () => browser.storage.local.get(null)

// A legacy install: one vault, cached addresses, a name and a cooldown record.
const legacyInstall = async () => {
  const a = await lockVault(TEST_MNEMONIC, 'pw-a')
  await writeVault(a)
  await browser.storage.local.set({
    [StorageKeys.addresses]: TEST_ADDRESSES,
    [StorageKeys.accountName]: { [TEST_ADDRESSES.solana]: 'Main' },
  })
  return a
}

// Add a second wallet the way onboarding does: park, add, cache addresses.
const addSecond = async () => {
  await parkActiveProfile()
  const b = await lockVault(OTHER_MNEMONIC, 'pw-b')
  await addProfile(b, B.solana)
  await browser.storage.local.set({ [StorageKeys.addresses]: B })
  return b
}

describe('wallet profiles', () => {
  it('reads a legacy single-wallet install unchanged', async () => {
    const a = await legacyInstall()
    expect(await listProfiles()).toEqual([
      { id: a.salt, addresses: TEST_ADDRESSES, active: true },
    ])
    expect(await readVault()).toEqual(a)
  })

  it('adds and switches wallets, preserving every ciphertext byte', async () => {
    const a = await legacyInstall()
    const b = await addSecond()
    expect((await listProfiles()).map((p) => [p.id, p.active])).toEqual([
      [b.salt, true],
      [a.salt, false],
    ])
    const epoch = (await all())[StorageKeys.lockEpoch]
    await switchProfile(a.salt)
    const stored = await all()
    expect(stored[StorageKeys.vault]).toEqual(a)
    expect(stored[StorageKeys.addresses]).toEqual(TEST_ADDRESSES)
    expect(stored[StorageKeys.walletProfiles]).toEqual([
      { vault: b, addresses: B },
    ])
    expect(stored[StorageKeys.lockEpoch]).not.toBe(epoch)
    // Both vaults still open with their own passwords only.
    expect((await unlockVault(a, 'pw-a')).mnemonic).toBe(TEST_MNEMONIC)
    expect(
      (
        await unlockVault(
          (stored[StorageKeys.walletProfiles] as { vault: LockedVault }[])[0]!
            .vault,
          'pw-b'
        )
      ).mnemonic
    ).toBe(OTHER_MNEMONIC)
  })

  it('never stores a recovery phrase or word in plaintext', async () => {
    await legacyInstall()
    await addSecond()
    const json = JSON.stringify(await all())
    for (const word of ['abandon', 'about', 'legal', 'winner', 'sausage'])
      expect(json).not.toContain(word)
  })

  it('rejects a duplicate wallet and a stale add from another window', async () => {
    await legacyInstall()
    await parkActiveProfile()
    const dup = await lockVault(TEST_MNEMONIC, 'pw-c')
    await expect(addProfile(dup, TEST_ADDRESSES.solana)).rejects.toBeInstanceOf(
      DuplicateProfileError
    )
    const b = await lockVault(OTHER_MNEMONIC, 'pw-b')
    await addProfile(b, B.solana)
    await expect(addProfile(dup, 'other')).rejects.toBeInstanceOf(
      ProfileChangedError
    )
    expect(await readVault()).toEqual(b)
  })

  it('cancelling add restores the parked wallet', async () => {
    const a = await legacyInstall()
    await parkActiveProfile()
    expect(await readVault()).toBeNull()
    await restoreParkedProfile()
    expect(await readVault()).toEqual(a)
    expect((await all())[StorageKeys.walletProfiles]).toBeUndefined()
  })

  it('keeps an unindexed legacy vault through a duplicate import and restore', async () => {
    const old = await lockVault(TEST_MNEMONIC, 'old')
    const duplicate = await lockVault(TEST_MNEMONIC, 'new')
    await writeVault(old)
    await parkActiveProfile()
    await expect(addProfile(duplicate, TEST_ADDRESSES.solana)).rejects.toThrow(
      'Unlock the existing wallet'
    )
    expect(await readVault()).toBeNull()
    expect((await all())[StorageKeys.walletProfiles]).toEqual([
      { vault: old, addresses: null },
    ])
    await restoreParkedProfile()
    expect(await readVault()).toEqual(old)
    await browser.storage.local.set({ [StorageKeys.addresses]: TEST_ADDRESSES })
    await parkActiveProfile()
    await expect(
      addProfile(duplicate, TEST_ADDRESSES.solana)
    ).rejects.toBeInstanceOf(DuplicateProfileError)
  })

  it('does not drop an older encrypted profile with no addresses field', async () => {
    const old = await lockVault(TEST_MNEMONIC, 'old')
    await browser.storage.local.set({
      [StorageKeys.walletProfiles]: [{ vault: old }],
    })
    expect(await listProfiles()).toEqual([
      { id: old.salt, active: false, addresses: null },
    ])
    await restoreParkedProfile()
    expect(await readVault()).toEqual(old)
  })

  it('removes a parked wallet with its name and cooldown only', async () => {
    const a = await legacyInstall()
    const b = await addSecond()
    await browser.storage.local.set({
      [StorageKeys.accountName]: {
        [TEST_ADDRESSES.solana]: 'Main',
        [B.solana]: 'Second',
      },
      [StorageKeys.vaultUnlockAttempts]: {
        [a.salt]: { failures: 3, until: 0 },
        [b.salt]: { failures: 2, until: 0 },
      },
    })
    expect(await removeProfile(a.salt)).toBe(1)
    const stored = await all()
    expect(stored[StorageKeys.vault]).toEqual(b)
    expect(stored[StorageKeys.walletProfiles]).toBeUndefined()
    expect(stored[StorageKeys.accountName]).toEqual({ [B.solana]: 'Second' })
    expect(stored[StorageKeys.vaultUnlockAttempts]).toEqual({
      [b.salt]: { failures: 2, until: 0 },
    })
  })

  it('removing the active wallet activates the next one', async () => {
    const a = await legacyInstall()
    const b = await addSecond()
    expect(await removeProfile(b.salt)).toBe(1)
    expect(await readVault()).toEqual(a)
    expect((await all())[StorageKeys.addresses]).toEqual(TEST_ADDRESSES)
    expect(await removeProfile(a.salt)).toBe(0)
    expect(await readVault()).toBeNull()
    await expect(switchProfile('missing')).rejects.toBeInstanceOf(
      ProfileChangedError
    )
  })
})
