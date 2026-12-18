import { useEffect } from 'react'

import { act, render, screen } from '@testing-library/react'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { StorageKeys } from '@/shared/lib/messaging/storageKeys'
import { session } from '@/shared/lib/session/client'
import { WrongPasswordError } from '@/shared/lib/vault/crypto'
import type * as CryptoModule from '@/shared/lib/vault/crypto'
import type { LockedVault } from '@/shared/lib/vault/crypto'
import type { FakeSession } from '@/test-utils/fakes'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { SessionProvider } from './SessionProvider'
import { useSession } from './useSession'
import type { SessionContextValue } from './useSession'

vi.mock('@/shared/lib/session/client', async () => {
  const { createFakeSession } = await import('@/test-utils/fakes')
  return { session: createFakeSession() }
})

vi.mock('@/shared/lib/session/withKeys', async () => {
  const { createFakeKeys } = await import('@/test-utils/fakes')
  return {
    withKeys: vi.fn(
      async (run: (keys: ReturnType<typeof createFakeKeys>) => unknown) =>
        run(createFakeKeys())
    ),
  }
})

vi.mock('@/shared/lib/vault/crypto', async (importOriginal) => {
  const original = await importOriginal<typeof CryptoModule>()
  const vault: LockedVault = {
    version: 1,
    kdf: 'pbkdf2-sha256',
    iterations: 600_000,
    salt: 'c2FsdA==',
    iv: 'aXY=',
    ciphertext: 'Y2lwaGVy',
  }
  return {
    ...original,
    lockVault: vi.fn(async () => vault),
    unlockVault: vi.fn(async (_vault: LockedVault, password: string) => {
      if (password !== 'correct-password') {
        throw new original.WrongPasswordError()
      }
      return { mnemonic: 'unused', key: [7, 8, 9] }
    }),
  }
})

const fakeSession = session as unknown as FakeSession

const storedVault: LockedVault = {
  version: 1,
  kdf: 'pbkdf2-sha256',
  iterations: 600_000,
  salt: 'c2FsdA==',
  iv: 'aXY=',
  ciphertext: 'Y2lwaGVy',
}

const holder: { current: SessionContextValue | null } = { current: null }

const Probe = () => {
  const value = useSession()
  useEffect(() => {
    holder.current = value
  })
  return <p data-testid="status">{value.status}</p>
}

const renderSession = () =>
  render(
    <SessionProvider>
      <Probe />
    </SessionProvider>
  )

const api = () => {
  if (!holder.current) throw new Error('session not rendered')
  return holder.current
}

describe('SessionProvider', () => {
  beforeEach(() => {
    fakeSession.key = null
    holder.current = null
  })

  it('reports noWallet without a vault', async () => {
    renderSession()
    expect(await screen.findByText('noWallet')).toBeInTheDocument()
  })

  it('reports locked with a vault and an empty stash', async () => {
    await fakeBrowser.storage.local.set({ [StorageKeys.vault]: storedVault })
    renderSession()
    expect(await screen.findByText('locked')).toBeInTheDocument()
  })

  it('reports unlocked with a vault and a stashed key', async () => {
    await fakeBrowser.storage.local.set({
      [StorageKeys.vault]: storedVault,
      [StorageKeys.addresses]: TEST_ADDRESSES,
    })
    fakeSession.key = [1, 2, 3]
    renderSession()
    expect(await screen.findByText('unlocked')).toBeInTheDocument()
    expect(api().addresses).toEqual(TEST_ADDRESSES)
  })

  it('surfaces WrongPasswordError on a wrong password', async () => {
    await fakeBrowser.storage.local.set({ [StorageKeys.vault]: storedVault })
    renderSession()
    await screen.findByText('locked')
    await expect(api().unlock('wrong-password')).rejects.toBeInstanceOf(
      WrongPasswordError
    )
    expect(fakeSession.key).toBeNull()
    expect(screen.getByTestId('status')).toHaveTextContent('locked')
  })

  it('unlocks, stashes the key and writes the public addresses', async () => {
    await fakeBrowser.storage.local.set({ [StorageKeys.vault]: storedVault })
    renderSession()
    await screen.findByText('locked')
    await act(() => api().unlock('correct-password'))
    expect(fakeSession.key).toEqual([7, 8, 9])
    expect(screen.getByTestId('status')).toHaveTextContent('unlocked')
    expect(api().addresses).toEqual(TEST_ADDRESSES)
    const stored = await fakeBrowser.storage.local.get(StorageKeys.addresses)
    expect(stored[StorageKeys.addresses]).toEqual(TEST_ADDRESSES)
  })

  it('lock() clears the stash', async () => {
    await fakeBrowser.storage.local.set({ [StorageKeys.vault]: storedVault })
    fakeSession.key = [1, 2, 3]
    renderSession()
    await screen.findByText('unlocked')
    const clear = vi.spyOn(fakeSession, 'clear')
    await act(() => api().lock())
    expect(clear).toHaveBeenCalledOnce()
    expect(fakeSession.key).toBeNull()
    expect(screen.getByTestId('status')).toHaveTextContent('locked')
  })

  it('createWallet() writes the vault and unlocks', async () => {
    renderSession()
    await screen.findByText('noWallet')
    await act(() => api().createWallet('phrase', 'correct-password'))
    const stored = await fakeBrowser.storage.local.get(StorageKeys.vault)
    expect(stored[StorageKeys.vault]).toEqual(storedVault)
    expect(screen.getByTestId('status')).toHaveTextContent('unlocked')
  })

  it('resetWallet() clears the vault, the stash and public state', async () => {
    await fakeBrowser.storage.local.set({
      [StorageKeys.vault]: storedVault,
      [StorageKeys.addresses]: TEST_ADDRESSES,
      [StorageKeys.activeChain]: 'avalanche',
      [StorageKeys.grants]: [
        {
          chain: 'solana',
          origin: 'https://app.example',
          address: TEST_ADDRESSES.solana,
          grantedAt: 1,
        },
      ],
    })
    fakeSession.key = [1, 2, 3]
    renderSession()
    await screen.findByText('unlocked')
    await act(() => api().resetWallet())
    expect(fakeSession.key).toBeNull()
    expect(await fakeBrowser.storage.local.get(null)).toEqual({})
    expect(screen.getByTestId('status')).toHaveTextContent('noWallet')
    expect(api().addresses).toBeNull()
  })

  it('re-checks the stash on window focus', async () => {
    await fakeBrowser.storage.local.set({ [StorageKeys.vault]: storedVault })
    fakeSession.key = [1, 2, 3]
    renderSession()
    await screen.findByText('unlocked')
    fakeSession.key = null
    act(() => {
      window.dispatchEvent(new Event('focus'))
    })
    expect(await screen.findByText('locked')).toBeInTheDocument()
  })

  it('touches the session on activity at most once per 5 s', async () => {
    const start = Date.UTC(2026, 0, 1)
    vi.useFakeTimers({ toFake: ['Date'], now: start })
    try {
      await fakeBrowser.storage.local.set({ [StorageKeys.vault]: storedVault })
      fakeSession.key = [1, 2, 3]
      const touch = vi.spyOn(fakeSession, 'touch')
      // Flush the passive effect that installs listeners after the async refresh.
      await act(async () => {
        renderSession()
      })
      expect(screen.getByTestId('status')).toHaveTextContent('unlocked')
      window.dispatchEvent(new Event('pointerdown'))
      expect(touch).toHaveBeenCalledOnce()
      vi.setSystemTime(start + 4_999)
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }))
      expect(touch).toHaveBeenCalledOnce()
      vi.setSystemTime(start + 5_000)
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b' }))
      expect(touch).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('throws outside the provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(() => render(<Probe />)).toThrow()
  })
})
