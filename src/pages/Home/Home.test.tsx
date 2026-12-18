import { useEffect } from 'react'
import type { ReactNode } from 'react'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { ModalProvider } from '@/providers/ModalProvider'
import { NetworkProvider, useNetwork } from '@/providers/NetworkProvider'
import type { ChainChangeListener } from '@/providers/NetworkProvider'
import type {
  SessionContextValue,
  WalletProfilesValue,
} from '@/providers/SessionProvider'
import { getChainAdapter } from '@/shared/chains'
import { buildSolanaTransfer } from '@/shared/chains/solana/transfer'
import type * as TransferModule from '@/shared/chains/solana/transfer'
import { AppRoutes } from '@/shared/constants/routes'
import { StorageKeys } from '@/shared/lib/messaging/storageKeys'
import type { ChainId } from '@/shared/types/chain'
import {
  createFakeAdapter,
  fakeSolanaRequest,
  TEST_ADDRESSES,
} from '@/test-utils/fakes'

import { Home } from './Home'

const session = vi.hoisted(() => ({
  current: null as SessionContextValue | null,
  wallets: null as WalletProfilesValue | null,
}))

vi.mock('@/providers/SessionProvider', () => ({
  useSession: () => session.current,
  useWalletProfiles: () => session.wallets,
}))

vi.mock('@/shared/chains', () => ({ getChainAdapter: vi.fn() }))

vi.mock('@/shared/chains/solana/transfer', async (importOriginal) => ({
  ...(await importOriginal<typeof TransferModule>()),
  buildSolanaTransfer: vi.fn(),
}))

vi.mock('@/pages/Home/components/Chat', () => ({
  Chat: (props: { aboveComposer?: ReactNode }) => {
    const { aboveComposer } = props
    return (
      <section aria-label="Agent chat">
        {aboveComposer}
        <input aria-label="Ask the agent" />
      </section>
    )
  },
}))

const getBalances = vi.fn((chain: ChainId) =>
  createFakeAdapter(chain).getBalances('')
)

const fetchMock = vi.fn<typeof fetch>()

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })

const pricesOk = async () =>
  jsonResponse({
    SOL: { usd: 100, change24h: 25 },
    USDC: { usd: 1, change24h: 0 },
    AVAX: { usd: 20, change24h: 0 },
  })

const Subscriber = (props: { listener: ChainChangeListener }) => {
  const { listener } = props
  const { onChainChange } = useNetwork()
  useEffect(() => onChainChange(listener), [listener, onChainChange])
  return null
}

const renderHome = (listener: ChainChangeListener = () => undefined) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createMemoryRouter(
    [
      {
        path: AppRoutes.home,
        element: (
          <>
            <Subscriber listener={listener} />
            <Home />
          </>
        ),
      },
      { path: AppRoutes.settings, element: <p>Settings page</p> },
    ],
    { initialEntries: [AppRoutes.home] }
  )
  render(
    <QueryClientProvider client={client}>
      <NetworkProvider>
        <ModalProvider>
          <RouterProvider router={router} />
        </ModalProvider>
      </NetworkProvider>
    </QueryClientProvider>
  )
  return { client, router }
}

describe('Home', () => {
  beforeEach(() => {
    session.current = {
      status: 'unlocked',
      addresses: TEST_ADDRESSES,
      unlock: vi.fn(),
      lock: vi.fn(async () => undefined),
      createWallet: vi.fn(),
      resetWallet: vi.fn(),
    }
    session.wallets = {
      profiles: [
        { id: 'salt-a', addresses: TEST_ADDRESSES, active: true },
        {
          id: 'salt-b',
          addresses: {
            solana: 'B1111111111111111111111111111111',
            avalanche: '0xb0',
          },
          active: false,
        },
      ],
      switchWallet: vi.fn(async () => undefined),
      addWallet: vi.fn(async () => undefined),
      cancelAddWallet: vi.fn(async () => undefined),
      removeWallet: vi.fn(async () => undefined),
    }
    getBalances.mockClear()
    vi.mocked(getChainAdapter).mockImplementation((chain) =>
      createFakeAdapter(chain, {
        getBalances: (address) => {
          void address
          return getBalances(chain)
        },
      })
    )
    fetchMock.mockReset()
    fetchMock.mockImplementation(pricesOk)
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows the account capsule without chain tabs or a lock button', async () => {
    renderHome()
    const header = await screen.findByRole('banner')
    expect(within(header).getByText('Account 1')).toBeInTheDocument()
    expect(within(header).getByText('HAgk…Kpqk')).toHaveAttribute(
      'title',
      TEST_ADDRESSES.solana
    )
    expect(
      within(header).getByRole('button', { name: 'Copy address' })
    ).toBeInTheDocument()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Lock' })
    ).not.toBeInTheDocument()
  })

  it('makes the chat the page with the balance bar above its composer', async () => {
    renderHome()
    const chat = await screen.findByRole('region', { name: 'Agent chat' })
    expect(within(chat).getByLabelText('Ask the agent')).toBeInTheDocument()
    const total = await within(chat).findByRole('region', {
      name: 'Total balance',
    })
    expect(within(total).getByText('$274.00')).toBeInTheDocument()
    expect(
      within(chat)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label'))
    ).toEqual(['Tokens', 'Send tokens', 'Receive'])
    expect(
      screen.queryByRole('button', { name: 'Open agent' })
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Ask agent' })
    ).not.toBeInTheDocument()
    expect(screen.queryByText('SOL')).not.toBeInTheDocument()
  })

  it('switches the account to Avalanche from the capsule dropdown', async () => {
    const user = userEvent.setup()
    const listener = vi.fn()
    const { client } = renderHome(listener)
    expect(
      await screen.findByRole('region', { name: 'Total balance' })
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Account 1/ }))
    const menu = screen.getByRole('menu')
    expect(
      within(menu).getByRole('menuitem', { name: /Solana/ })
    ).toHaveAttribute('aria-current', 'true')
    await user.click(within(menu).getByRole('menuitem', { name: /Avalanche/ }))

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(
      await screen.findByTitle(TEST_ADDRESSES.avalanche)
    ).toBeInTheDocument()
    expect(screen.queryByTitle(TEST_ADDRESSES.solana)).not.toBeInTheDocument()
    expect(listener).toHaveBeenCalledOnce()
    expect(listener).toHaveBeenCalledWith('avalanche')
    expect(
      client.getQueryData(['balances', 'avalanche', TEST_ADDRESSES.avalanche])
    ).toBeDefined()

    await user.click(screen.getByRole('button', { name: 'Tokens' }))
    const dialog = await screen.findByRole('dialog', { name: 'Tokens' })
    expect(within(dialog).queryByRole('tab')).not.toBeInTheDocument()
    expect(await within(dialog).findByText('AVAX')).toBeInTheDocument()
    expect(within(dialog).queryByText('SOL')).not.toBeInTheDocument()
  })

  it('sends a token: validates the form and opens the review sheet', async () => {
    const user = userEvent.setup()
    vi.mocked(buildSolanaTransfer).mockResolvedValue(fakeSolanaRequest)
    renderHome()
    expect(
      await screen.findByRole('region', { name: 'Total balance' })
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Send tokens' }))
    const dialog = await screen.findByRole('dialog', { name: 'Send' })
    const tokens = await within(dialog).findByRole('group', {
      name: 'Token to send',
    })
    expect(within(tokens).getByRole('button', { name: /SOL/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    const review = within(dialog).getByRole('button', { name: 'Send' })
    expect(review).toBeDisabled()

    const recipient = within(dialog).getByLabelText('Recipient')
    await user.type(recipient, TEST_ADDRESSES.avalanche)
    expect(
      within(dialog).getByText('Not a valid address for this network.')
    ).toBeInTheDocument()
    await user.clear(recipient)
    await user.type(recipient, 'GmaDrppBC7P5ARKV8g3djiwP89vz1jLK23V2GBjuAEGB')

    const amount = within(dialog).getByLabelText('Amount')
    await user.type(amount, '2')
    expect(
      within(dialog).getByText('Amount exceeds the balance.')
    ).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Max' }))
    expect(amount).toHaveValue('1.499')

    await user.click(within(tokens).getByRole('button', { name: /USDC/ }))
    expect(amount).toHaveValue('')
    await user.type(amount, '1,5')
    await user.click(review)

    await waitFor(() =>
      expect(buildSolanaTransfer).toHaveBeenCalledWith({
        owner: TEST_ADDRESSES.solana,
        recipient: 'GmaDrppBC7P5ARKV8g3djiwP89vz1jLK23V2GBjuAEGB',
        token: expect.objectContaining({ symbol: 'USDC' }),
        amount: 1_500_000n,
      })
    )
    expect(
      await screen.findByRole('dialog', { name: 'Review transaction' })
    ).toBeInTheDocument()
  })

  it('picks a chain in Receive and shows its QR code and full address', async () => {
    const user = userEvent.setup()
    renderHome()
    await user.click(await screen.findByRole('button', { name: 'Receive' }))
    const dialog = await screen.findByRole('dialog', { name: 'Receive' })
    expect(within(dialog).getByText('Solana')).toBeInTheDocument()
    expect(within(dialog).getByText('Avalanche')).toBeInTheDocument()
    expect(
      within(dialog).queryByRole('img', { name: 'QR code of the address' })
    ).not.toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: /Avalanche/ }))
    expect(
      within(dialog).getByRole('img', { name: 'QR code of the address' })
    ).toBeInTheDocument()
    expect(
      within(dialog).getByText(TEST_ADDRESSES.avalanche)
    ).toBeInTheDocument()
    expect(
      within(dialog).getByRole('button', { name: 'Copy address' })
    ).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Back' }))
    expect(within(dialog).getByText('Solana')).toBeInTheDocument()
    expect(
      within(dialog).queryByRole('img', { name: 'QR code of the address' })
    ).not.toBeInTheDocument()
  })

  it('renames the account locally from the account menu', async () => {
    const user = userEvent.setup()
    renderHome()
    await user.click(await screen.findByRole('button', { name: /Account 1/ }))
    await user.click(screen.getByRole('menuitem', { name: 'Rename account' }))
    const dialog = await screen.findByRole('dialog', { name: 'Rename account' })
    const input = within(dialog).getByLabelText('Account name')
    await user.clear(input)
    await user.type(input, 'Trading')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))

    expect(
      await screen.findByRole('button', { name: /Trading/ })
    ).toBeInTheDocument()
    expect(
      (await fakeBrowser.storage.local.get(StorageKeys.accountName))[
        StorageKeys.accountName
      ]
    ).toEqual({ [TEST_ADDRESSES.solana]: 'Trading' })
  })

  it('opens settings from the header', async () => {
    const user = userEvent.setup()
    const { router } = renderHome()
    await user.click(await screen.findByRole('button', { name: 'Settings' }))
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(AppRoutes.settings)
    )
  })

  it('lists wallets in the account menu and switches or adds one', async () => {
    const user = userEvent.setup()
    renderHome()
    await user.click(await screen.findByRole('button', { name: /Account 1/ }))
    const menu = screen.getByRole('menu', { name: 'Accounts' })
    expect(within(menu).getByText('Wallets')).toBeInTheDocument()
    const items = within(menu).getAllByRole('menuitem', { name: /Account 1/ })
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveAttribute('aria-current', 'true')
    await user.click(items[0]!)
    expect(session.wallets?.switchWallet).not.toHaveBeenCalled()
    await user.click(await screen.findByRole('button', { name: /Account 1/ }))
    await user.click(
      within(screen.getByRole('menu')).getAllByRole('menuitem', {
        name: /Account 1/,
      })[1]!
    )
    expect(session.wallets?.switchWallet).toHaveBeenCalledWith('salt-b')
    await user.click(await screen.findByRole('button', { name: /Account 1/ }))
    await user.click(
      screen.getByRole('menuitem', { name: 'Add or import wallet' })
    )
    expect(session.wallets?.addWallet).toHaveBeenCalledOnce()
  })
})
