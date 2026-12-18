import { render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { AppRoutes } from '@/shared/constants/routes'
import { StorageKeys } from '@/shared/lib/messaging/storageKeys'
import { session } from '@/shared/lib/session/client'
import type { LockedVault } from '@/shared/lib/vault/crypto'
import type { FakeSession } from '@/test-utils/fakes'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { AppProviders } from './components/AppProviders'
import { routes } from './router'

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

vi.mock('@/shared/chains', async () => {
  const { createFakeAdapter } = await import('@/test-utils/fakes')
  return {
    getChainAdapter: (chain: 'solana' | 'avalanche') =>
      createFakeAdapter(chain),
  }
})

vi.mock('@/pages/Home/components/Chat', () => ({
  Chat: () => <div data-testid="chat" />,
}))

const fakeSession = session as unknown as FakeSession

const storedVault: LockedVault = {
  version: 1,
  kdf: 'pbkdf2-sha256',
  iterations: 600_000,
  salt: 'c2FsdA==',
  iv: 'aXY=',
  ciphertext: 'Y2lwaGVy',
}

const renderAt = (path: string) => {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>
  )
  return router
}

describe('side panel router', () => {
  beforeEach(() => {
    fakeSession.key = null
  })

  it('sends noWallet to onboarding', async () => {
    const router = renderAt(AppRoutes.home)
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(AppRoutes.onboarding)
    )
  })

  it('sends locked to unlock', async () => {
    await fakeBrowser.storage.local.set({ [StorageKeys.vault]: storedVault })
    const router = renderAt(AppRoutes.settings)
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(AppRoutes.unlock)
    )
  })

  it('keeps an unlocked session on home', async () => {
    await fakeBrowser.storage.local.set({
      [StorageKeys.vault]: storedVault,
      [StorageKeys.addresses]: TEST_ADDRESSES,
    })
    fakeSession.key = [1, 2, 3]
    const router = renderAt(AppRoutes.home)
    await waitFor(() =>
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    )
    expect(router.state.location.pathname).toBe(AppRoutes.home)
  })

  it('sends an unlocked session away from onboarding and unlock', async () => {
    await fakeBrowser.storage.local.set({
      [StorageKeys.vault]: storedVault,
      [StorageKeys.addresses]: TEST_ADDRESSES,
    })
    fakeSession.key = [1, 2, 3]
    const router = renderAt(AppRoutes.unlock)
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(AppRoutes.home)
    )
  })

  it('shows a spinner while the session loads', () => {
    renderAt(AppRoutes.home)
    expect(screen.getByRole('status')).toBeInTheDocument()
  })
})
