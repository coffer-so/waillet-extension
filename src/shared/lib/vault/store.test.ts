import { fakeBrowser } from 'wxt/testing/fake-browser'

import { StorageKeys } from '@/shared/lib/messaging/storageKeys'

import type { LockedVault } from './crypto'
import { clearVault, readVault, writeVault } from './store'

const vault: LockedVault = {
  version: 1,
  kdf: 'pbkdf2-sha256',
  iterations: 600000,
  salt: 'c2FsdA==',
  iv: 'aXY=',
  ciphertext: 'Y2lwaGVy',
}

describe('vault store', () => {
  it('returns null when no vault is stored', async () => {
    await expect(readVault()).resolves.toBeNull()
  })

  it('writes and reads the vault under the vault key', async () => {
    await writeVault(vault)
    await expect(readVault()).resolves.toEqual(vault)
    const stored = await fakeBrowser.storage.local.get(StorageKeys.vault)
    expect(stored[StorageKeys.vault]).toEqual(vault)
  })

  it('returns null for a malformed stored value', async () => {
    await fakeBrowser.storage.local.set({ [StorageKeys.vault]: { version: 2 } })
    await expect(readVault()).resolves.toBeNull()
  })

  it('clears the vault', async () => {
    await writeVault(vault)
    await clearVault()
    await expect(readVault()).resolves.toBeNull()
  })
})
