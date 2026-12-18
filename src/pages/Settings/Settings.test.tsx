import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { ModalProvider } from '@/providers/ModalProvider'
import { SessionProvider } from '@/providers/SessionProvider'
import { AppRoutes } from '@/shared/constants/routes'
import type { Grant } from '@/shared/lib/messaging/protocol'
import { StorageKeys } from '@/shared/lib/messaging/storageKeys'
import { session } from '@/shared/lib/session/client'
import type { LockedVault } from '@/shared/lib/vault/crypto'
import type { FakeSession } from '@/test-utils/fakes'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { Settings } from './Settings'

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

const logout = vi.hoisted(() => vi.fn())

vi.mock('@/providers/AgentProvider', () => ({
  useAgent: () => ({ logout }),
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

const grants: Grant[] = [
  {
    chain: 'solana',
    origin: 'https://swap.example',
    address: TEST_ADDRESSES.solana,
    grantedAt: 1,
  },
  {
    chain: 'avalanche',
    origin: 'https://lend.example',
    address: TEST_ADDRESSES.avalanche,
    grantedAt: 2,
  },
]

const renderSettings = async () => {
  await fakeBrowser.storage.local.set({
    [StorageKeys.vault]: storedVault,
    [StorageKeys.addresses]: TEST_ADDRESSES,
    [StorageKeys.grants]: grants,
  })
  fakeSession.key = [1, 2, 3]
  const router = createMemoryRouter(
    [
      { path: AppRoutes.settings, element: <Settings /> },
      { path: AppRoutes.home, element: <p>Home page</p> },
      { path: AppRoutes.onboarding, element: <p>Onboarding page</p> },
      { path: AppRoutes.unlock, element: <p>Unlock page</p> },
    ],
    { initialEntries: [AppRoutes.settings] }
  )
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SessionProvider>
        <ModalProvider>
          <RouterProvider router={router} />
        </ModalProvider>
      </SessionProvider>
    </QueryClientProvider>
  )
  return router
}

const storedGrants = async () =>
  (await fakeBrowser.storage.local.get(StorageKeys.grants))[StorageKeys.grants]

describe('Settings', () => {
  beforeEach(() => {
    logout.mockClear()
  })

  it('lists grants with origin and chain', async () => {
    await renderSettings()
    expect(await screen.findByText('https://swap.example')).toBeInTheDocument()
    expect(screen.getByText('https://lend.example')).toBeInTheDocument()
    const swapRow = screen
      .getByText('https://swap.example')
      .closest('[data-grant]') as HTMLElement
    expect(within(swapRow).getByText(/Solana/)).toBeInTheDocument()
    const lendRow = screen
      .getByText('https://lend.example')
      .closest('[data-grant]') as HTMLElement
    expect(within(lendRow).getByText(/Avalanche/)).toBeInTheDocument()
  })

  it('revokes one grant', async () => {
    const user = userEvent.setup()
    await renderSettings()
    await user.click(
      await screen.findByRole('button', {
        name: 'Revoke https://swap.example',
      })
    )
    await waitFor(() =>
      expect(screen.queryByText('https://swap.example')).not.toBeInTheDocument()
    )
    expect(screen.getByText('https://lend.example')).toBeInTheDocument()
    expect(await storedGrants()).toEqual([grants[1]])
  })

  it('shows an empty state without grants', async () => {
    await renderSettings()
    await fakeBrowser.storage.local.set({ [StorageKeys.grants]: [] })
    expect(await screen.findByText('No connected sites')).toBeInTheDocument()
  })

  it('switches the theme', async () => {
    const user = userEvent.setup()
    await renderSettings()
    const toggle = screen.getByRole('switch', { name: 'Dark theme' })
    const before = toggle.getAttribute('aria-checked') === 'true'
    await user.click(toggle)
    const expected = before ? 'light' : 'dark'
    expect(document.documentElement.dataset.theme).toBe(expected)
    const stored = await fakeBrowser.storage.local.get(StorageKeys.theme)
    expect(stored[StorageKeys.theme]).toBe(expected)
  })

  it('asks for confirmation, then clears the vault, grants and chat', async () => {
    const user = userEvent.setup()
    const router = await renderSettings()
    await screen.findByText('https://swap.example')

    await user.click(screen.getByRole('button', { name: 'Reset wallet' }))
    const dialog = await screen.findByRole('dialog')
    expect(
      (await fakeBrowser.storage.local.get(StorageKeys.vault))[
        StorageKeys.vault
      ]
    ).toBeDefined()
    expect(logout).not.toHaveBeenCalled()

    await user.click(within(dialog).getByRole('button', { name: 'Reset' }))

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(AppRoutes.onboarding)
    )
    const stored = await fakeBrowser.storage.local.get(null)
    expect(stored[StorageKeys.vault]).toBeUndefined()
    expect(stored[StorageKeys.grants]).toBeUndefined()
    expect(stored[StorageKeys.addresses]).toBeUndefined()
    expect(fakeSession.key).toBeNull()
    expect(logout).toHaveBeenCalledOnce()
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )
  })

  it('keeps the wallet when the confirmation is cancelled', async () => {
    const user = userEvent.setup()
    await renderSettings()
    await user.click(screen.getByRole('button', { name: 'Reset wallet' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )
    expect(
      (await fakeBrowser.storage.local.get(StorageKeys.vault))[
        StorageKeys.vault
      ]
    ).toBeDefined()
    expect(logout).not.toHaveBeenCalled()
  })

  it('goes back home', async () => {
    const user = userEvent.setup()
    const router = await renderSettings()
    await user.click(screen.getByRole('button', { name: 'Back' }))
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(AppRoutes.home)
    )
  })

  it('hides Remove this wallet with a single wallet', async () => {
    await renderSettings()
    await screen.findByText('https://swap.example')
    expect(
      screen.queryByRole('button', { name: 'Remove this wallet' })
    ).not.toBeInTheDocument()
  })

  it('removes only the active wallet after confirmation', async () => {
    const user = userEvent.setup()
    const second: LockedVault = { ...storedVault, salt: 'c2Vjb25k' }
    const B = { solana: 'B-solana', avalanche: '0xb0' }
    await fakeBrowser.storage.local.set({
      [StorageKeys.walletProfiles]: [{ vault: second, addresses: B }],
      [StorageKeys.accountName]: {
        [TEST_ADDRESSES.solana]: 'Main',
        [B.solana]: 'Two',
      },
    })
    const router = await renderSettings()
    const remove = await screen.findByRole('button', {
      name: 'Remove this wallet',
    })

    await user.click(remove)
    let dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )
    expect(
      (await fakeBrowser.storage.local.get(StorageKeys.vault))[
        StorageKeys.vault
      ]
    ).toEqual(storedVault)

    await user.click(remove)
    dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }))
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(AppRoutes.unlock)
    )
    const stored = await fakeBrowser.storage.local.get(null)
    expect(stored[StorageKeys.vault]).toEqual(second)
    expect(stored[StorageKeys.addresses]).toEqual(B)
    expect(stored[StorageKeys.walletProfiles]).toBeUndefined()
    expect(stored[StorageKeys.accountName]).toEqual({ [B.solana]: 'Two' })
    expect(fakeSession.key).toBeNull()
    expect(logout).toHaveBeenCalledOnce()
  })
})
