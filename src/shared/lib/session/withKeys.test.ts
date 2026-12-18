import { LockedError } from '@/shared/lib/errors'
import { lockVault, unlockVault } from '@/shared/lib/vault/crypto'
import { writeVault } from '@/shared/lib/vault/store'
import type { DerivedKeys } from '@/shared/types/chain'
import { TEST_ADDRESSES, TEST_MNEMONIC } from '@/test-utils/fakes'

import { session } from './client'
import { withKeys } from './withKeys'

const isZero = (bytes: Uint8Array) => bytes.every((byte) => byte === 0)

const unlocked = async () => {
  const vault = await lockVault(TEST_MNEMONIC, 'pw')
  const { key } = await unlockVault(vault, 'pw')
  await writeVault(vault)
  vi.spyOn(session, 'get').mockResolvedValue(key)
}

describe('withKeys', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('throws LockedError when the stash has no key', async () => {
    vi.spyOn(session, 'get').mockResolvedValue(null)
    const run = vi.fn()
    await expect(withKeys(run)).rejects.toBeInstanceOf(LockedError)
    expect(run).not.toHaveBeenCalled()
  })

  it('throws LockedError when no vault is stored', async () => {
    vi.spyOn(session, 'get').mockResolvedValue(
      await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
        'decrypt',
      ])
    )
    const run = vi.fn()
    await expect(withKeys(run)).rejects.toBeInstanceOf(LockedError)
    expect(run).not.toHaveBeenCalled()
  })

  it('clears the stash and throws LockedError when the key does not fit the vault', async () => {
    await writeVault(await lockVault(TEST_MNEMONIC, 'pw'))
    vi.spyOn(session, 'get').mockResolvedValue(
      await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
        'decrypt',
      ])
    )
    const clear = vi.spyOn(session, 'clear').mockResolvedValue()
    await expect(withKeys(vi.fn())).rejects.toBeInstanceOf(LockedError)
    expect(clear).toHaveBeenCalledOnce()
  })

  it('passes derived keys to run and zero-fills them after it resolves', async () => {
    await unlocked()
    let seen: DerivedKeys | null = null
    const result = await withKeys(async (keys) => {
      seen = keys
      expect(keys.solana.address).toBe(TEST_ADDRESSES.solana)
      expect(keys.avalanche.address).toBe(TEST_ADDRESSES.avalanche)
      expect(isZero(keys.solana.secretKey)).toBe(false)
      expect(isZero(keys.avalanche.privateKey)).toBe(false)
      return 'done'
    })
    expect(result).toBe('done')
    const keys = seen as DerivedKeys | null
    expect(keys && isZero(keys.solana.secretKey)).toBe(true)
    expect(keys && isZero(keys.avalanche.privateKey)).toBe(true)
  })

  it('zero-fills the keys after run rejects', async () => {
    await unlocked()
    let seen: DerivedKeys | null = null
    const failure = new Error('boom')
    await expect(
      withKeys(async (keys) => {
        seen = keys
        throw failure
      })
    ).rejects.toBe(failure)
    const keys = seen as DerivedKeys | null
    expect(keys?.solana.secretKey).toHaveLength(64)
    expect(keys && isZero(keys.solana.secretKey)).toBe(true)
    expect(keys && isZero(keys.avalanche.privateKey)).toBe(true)
  })
})
