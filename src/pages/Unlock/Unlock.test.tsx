import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { SessionProvider } from '@/providers/SessionProvider'
import { AppRoutes } from '@/shared/constants/routes'
import { StorageKeys } from '@/shared/lib/messaging/storageKeys'
import type * as CryptoModule from '@/shared/lib/vault/crypto'
import type { LockedVault } from '@/shared/lib/vault/crypto'

import { Unlock } from './Unlock'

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
  return {
    ...original,
    unlockVault: vi.fn(async (_vault: LockedVault, password: string) => {
      if (password !== 'correct-password') {
        throw new original.WrongPasswordError()
      }
      return { mnemonic: 'unused', keyBytes: new Uint8Array([7, 8, 9]) }
    }),
  }
})

const storedVault: LockedVault = {
  version: 1,
  kdf: 'pbkdf2-sha256',
  iterations: 600_000,
  salt: 'c2FsdA==',
  iv: 'aXY=',
  ciphertext: 'Y2lwaGVy',
}

const renderUnlock = async () => {
  await fakeBrowser.storage.local.set({ [StorageKeys.vault]: storedVault })
  const router = createMemoryRouter(
    [
      { path: AppRoutes.unlock, element: <Unlock /> },
      { path: AppRoutes.home, element: <p>Home page</p> },
    ],
    { initialEntries: [AppRoutes.unlock] }
  )
  render(
    <SessionProvider>
      <RouterProvider router={router} />
    </SessionProvider>
  )
  return router
}

describe('Unlock', () => {
  it('shows "Wrong password" and keeps the typed value', async () => {
    const user = userEvent.setup()
    await renderUnlock()
    const field = screen.getByLabelText('Password')
    await user.type(field, 'wrong-password')
    await user.click(screen.getByRole('button', { name: 'Unlock' }))
    expect(await screen.findByText('Wrong password')).toBeInTheDocument()
    expect(field).toHaveValue('wrong-password')
    expect(field).toHaveAttribute('aria-invalid', 'true')
  })

  it('unlocks with the right password and goes home', async () => {
    const user = userEvent.setup()
    const router = await renderUnlock()
    await user.type(screen.getByLabelText('Password'), 'correct-password')
    await user.click(screen.getByRole('button', { name: 'Unlock' }))
    expect(await screen.findByText('Home page')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe(AppRoutes.home)
  })
})
