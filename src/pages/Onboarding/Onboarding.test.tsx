import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { SessionProvider } from '@/providers/SessionProvider'
import { AppRoutes } from '@/shared/constants/routes'
import type * as MnemonicModule from '@/shared/lib/keyring/mnemonic'
import { StorageKeys } from '@/shared/lib/messaging/storageKeys'
import { lockVault } from '@/shared/lib/vault/crypto'
import type * as CryptoModule from '@/shared/lib/vault/crypto'
import type { LockedVault } from '@/shared/lib/vault/crypto'
import { TEST_ADDRESSES, TEST_MNEMONIC } from '@/test-utils/fakes'

import {
  BackupCheck,
  CreateWallet,
  ImportWallet,
  SetPassword,
  Welcome,
} from './components'
import { Onboarding } from './Onboarding'

vi.mock('@/shared/lib/keyring/mnemonic', async (importOriginal) => {
  const original = await importOriginal<typeof MnemonicModule>()
  const { TEST_MNEMONIC: phrase } = await import('@/test-utils/fakes')
  return { ...original, generateMnemonic: vi.fn(() => phrase) }
})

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
    unlockVault: vi.fn(async () => ({
      mnemonic: 'unused',
      keyBytes: new Uint8Array([7, 8, 9]),
    })),
  }
})

const PASSWORD = 'long-enough-password'

const renderOnboarding = () => {
  const router = createMemoryRouter(
    [
      {
        path: AppRoutes.onboarding,
        element: <Onboarding />,
        children: [
          { index: true, element: <Welcome /> },
          { path: AppRoutes.onboardingCreate, element: <CreateWallet /> },
          { path: AppRoutes.onboardingBackup, element: <BackupCheck /> },
          { path: AppRoutes.onboardingImport, element: <ImportWallet /> },
          { path: AppRoutes.onboardingPassword, element: <SetPassword /> },
        ],
      },
      { path: AppRoutes.home, element: <p>Home page</p> },
    ],
    { initialEntries: [AppRoutes.onboarding] }
  )
  render(
    <SessionProvider>
      <RouterProvider router={router} />
    </SessionProvider>
  )
  return router
}

describe('Onboarding', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('shows 12 words, then checks words #3, #7 and #11', async () => {
    const user = userEvent.setup()
    const router = renderOnboarding()
    await user.click(
      await screen.findByRole('button', { name: 'Create a new wallet' })
    )
    const words = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(words).toHaveLength(12)
    expect(words[11]).toHaveTextContent('about')
    await user.click(screen.getByRole('button', { name: 'I saved it' }))

    expect(router.state.location.pathname).toBe(AppRoutes.onboardingBackup)
    const word3 = screen.getByLabelText('Word #3')
    const word7 = screen.getByLabelText('Word #7')
    const word11 = screen.getByLabelText('Word #11')
    const next = screen.getByRole('button', { name: 'Continue' })
    expect(next).toBeDisabled()

    await user.type(word3, 'about')
    await user.type(word7, 'abandon')
    await user.type(word11, 'abandon')
    expect(next).toBeDisabled()

    await user.clear(word3)
    await user.type(word3, 'abandon')
    await waitFor(() => expect(next).toBeEnabled())
    await user.click(next)
    expect(router.state.location.pathname).toBe(AppRoutes.onboardingPassword)
  })

  it('rejects an invalid recovery phrase on import', async () => {
    const user = userEvent.setup()
    const router = renderOnboarding()
    await user.click(
      await screen.findByRole('button', { name: 'I already have a wallet' })
    )
    await user.type(
      screen.getByLabelText('Recovery phrase'),
      'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon'
    )
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(
      await screen.findByText('Recovery phrase is not valid')
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe(AppRoutes.onboardingImport)
  })

  it('writes the vault on completion and lands on home', async () => {
    const user = userEvent.setup()
    const router = renderOnboarding()
    await user.click(
      await screen.findByRole('button', { name: 'I already have a wallet' })
    )
    await user.type(
      screen.getByLabelText('Recovery phrase'),
      `  ${TEST_MNEMONIC.toUpperCase()} `
    )
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    await screen.findByLabelText('Password')
    await user.type(screen.getByLabelText('Password'), PASSWORD)
    await user.type(screen.getByLabelText('Confirm password'), PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Create wallet' }))

    expect(await screen.findByText('Home page')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe(AppRoutes.home)
    expect(lockVault).toHaveBeenCalledWith(TEST_MNEMONIC, PASSWORD)
    const stored = await fakeBrowser.storage.local.get([
      StorageKeys.vault,
      StorageKeys.addresses,
    ])
    expect(stored[StorageKeys.vault]).toMatchObject({ version: 1 })
    expect(stored[StorageKeys.addresses]).toEqual(TEST_ADDRESSES)
  })

  it('shows password errors before creating the wallet', async () => {
    const user = userEvent.setup()
    renderOnboarding()
    await user.click(
      await screen.findByRole('button', { name: 'I already have a wallet' })
    )
    await user.type(screen.getByLabelText('Recovery phrase'), TEST_MNEMONIC)
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.type(await screen.findByLabelText('Password'), 'short')
    await user.type(screen.getByLabelText('Confirm password'), 'other')
    await user.click(screen.getByRole('button', { name: 'Create wallet' }))
    expect(
      await screen.findByText('Use at least 8 characters')
    ).toBeInTheDocument()
    expect(lockVault).not.toHaveBeenCalled()
  })

  it('never puts the phrase in the URL or storage before encryption', async () => {
    const user = userEvent.setup()
    const router = renderOnboarding()
    await user.click(
      await screen.findByRole('button', { name: 'Create a new wallet' })
    )
    expect(router.state.location.pathname).not.toContain('abandon')
    expect(router.state.location.search).toBe('')
    expect(JSON.stringify(router.state.location.state ?? null)).not.toContain(
      'abandon'
    )
    expect(JSON.stringify(await fakeBrowser.storage.local.get(null))).toBe('{}')
  })
})
