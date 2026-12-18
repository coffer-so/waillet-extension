import { browser } from 'wxt/browser'

import { StorageKeys } from '@/shared/lib/messaging/storageKeys'
import { TEST_ADDRESSES, TEST_MNEMONIC } from '@/test-utils/fakes'

import { lockVault, WrongPasswordError } from './crypto'
import { writeVault } from './store'
import { unlockStoredVault } from './unlock'

describe('vault unlock throttle', () => {
  beforeEach(async () => {
    let queue = Promise.resolve()
    vi.stubGlobal('navigator', {
      locks: {
        request: (_name: string, run: () => Promise<void>) => {
          const current = queue.then(run)
          queue = current.catch(() => undefined)
          return current
        },
      },
    })
    vi.useFakeTimers({ toFake: ['Date'] })
    await writeVault(await lockVault(TEST_MNEMONIC, 'old-weak'))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })
  it('serializes attempts, survives reopening, backs off and resets on legacy unlock', async () => {
    const attempts = await Promise.allSettled(
      Array.from({ length: 5 }, () => unlockStoredVault('bad'))
    )
    expect(attempts.every((t) => t.status === 'rejected')).toBe(true)
    vi.resetModules()
    const reopened = await import('./unlock')
    await expect(reopened.unlockStoredVault('old-weak')).rejects.toThrow(
      '30 seconds'
    )
    vi.advanceTimersByTime(30_000)
    await expect(unlockStoredVault('bad')).rejects.toThrow('60 seconds')
    vi.advanceTimersByTime(60_000)
    expect((await unlockStoredVault('old-weak')).extractable).toBe(false)
    expect(
      await browser.storage.local.get(StorageKeys.vaultUnlockAttempts)
    ).toEqual({})
    await expect(unlockStoredVault('bad')).rejects.toBeInstanceOf(
      WrongPasswordError
    )
  })
})

describe('per-wallet unlock throttle', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
  })
  afterEach(() => {
    vi.useRealTimers()
  })
  it('keeps each wallet backoff across switches and reads the legacy record', async () => {
    const { parkActiveProfile, addProfile, switchProfile } =
      await import('./profiles')
    const a = await lockVault(TEST_MNEMONIC, 'pw-a')
    await writeVault(a)
    await browser.storage.local.set({
      [StorageKeys.addresses]: TEST_ADDRESSES,
      [StorageKeys.vaultUnlockAttempts]: {
        salt: a.salt,
        failures: 4,
        until: 0,
      },
    })
    await expect(unlockStoredVault('bad')).rejects.toThrow('30 seconds')
    await parkActiveProfile()
    const b = await lockVault(TEST_MNEMONIC.replace('about', 'above'), 'pw-b')
    await addProfile(b, 'b')
    await expect(unlockStoredVault('bad')).rejects.toBeInstanceOf(
      WrongPasswordError
    )
    await switchProfile(a.salt)
    await expect(unlockStoredVault('pw-a')).rejects.toThrow('seconds')
  })
})
