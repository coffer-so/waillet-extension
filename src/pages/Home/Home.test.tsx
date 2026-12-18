import { useEffect } from 'react'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'

import { ModalProvider } from '@/providers/ModalProvider'
import { NetworkProvider, useNetwork } from '@/providers/NetworkProvider'
import type { ChainChangeListener } from '@/providers/NetworkProvider'
import type { SessionContextValue } from '@/providers/SessionProvider'
import { getChainAdapter } from '@/shared/chains'
import { buildSolanaTransfer } from '@/shared/chains/solana/transfer'
import type * as TransferModule from '@/shared/chains/solana/transfer'
import { AppRoutes } from '@/shared/constants/routes'
import { SolanaMints } from '@/shared/constants/tokens'
import type { ChainId } from '@/shared/types/chain'
import {
  createFakeAdapter,
  fakeSolanaRequest,
  TEST_ADDRESSES,
} from '@/test-utils/fakes'

import { Home } from './Home'

const session = vi.hoisted(() => ({
  current: null as SessionContextValue | null,
}))

vi.mock('@/providers/SessionProvider', () => ({
  useSession: () => session.current,
}))

vi.mock('@/shared/chains', () => ({ getChainAdapter: vi.fn() }))

vi.mock('@/shared/chains/solana/transfer', async (importOriginal) => ({
  ...(await importOriginal<typeof TransferModule>()),
  buildSolanaTransfer: vi.fn(),
}))

vi.mock('@/pages/Home/components/Chat', () => ({
  Chat: (props: { draft?: { text: string } | null }) => {
    const { draft } = props
    return (
      <input aria-label="Ask the agent" readOnly value={draft?.text ?? ''} />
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

const pricesOk = async (input: Parameters<typeof fetch>[0]) =>
  String(input).includes('coingecko')
    ? jsonResponse({ 'avalanche-2': { usd: 20, usd_24h_change: 0 } })
    : jsonResponse({
        [SolanaMints.wSOL]: { usdPrice: 100, priceChange24h: 25 },
        [SolanaMints.USDC]: { usdPrice: 1, priceChange24h: 0 },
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

  it('sums every priced token of both chains into the total with the 24h change', async () => {
    renderHome()
    const total = await screen.findByRole('region', { name: 'Total balance' })
    expect(within(total).getByText('$274.00')).toBeInTheDocument()
    expect(within(total).getByText('+$30.00')).toBeInTheDocument()
    expect(within(total).getByText('+12.30%')).toBeInTheDocument()
    expect(getBalances).toHaveBeenCalledWith('solana')
    expect(getBalances).toHaveBeenCalledWith('avalanche')
    expect(await screen.findByText('$150.00')).toBeInTheDocument()
    expect(screen.getByText('1.5')).toBeInTheDocument()
  })

  it('keeps amounts and shows a dash when prices fail', async () => {
    fetchMock.mockImplementation(async () => jsonResponse({}, 500))
    renderHome()
    const total = await screen.findByRole('region', { name: 'Total balance' })
    expect(within(total).getByText('—')).toBeInTheDocument()
    expect(screen.getByText('1.5')).toBeInTheDocument()
    expect(screen.queryByText('$150.00')).not.toBeInTheDocument()
  })

  it('switches the account to Avalanche from the capsule dropdown', async () => {
    const user = userEvent.setup()
    const listener = vi.fn()
    const { client } = renderHome(listener)
    expect(await screen.findByText('SOL')).toBeInTheDocument()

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
    expect(await screen.findByText('AVAX')).toBeInTheDocument()
    expect(listener).toHaveBeenCalledOnce()
    expect(listener).toHaveBeenCalledWith('avalanche')
    expect(
      client.getQueryData(['balances', 'avalanche', TEST_ADDRESSES.avalanche])
    ).toBeDefined()
  })

  it('opens the agent sheet from Ask agent and closes it with the button or the backdrop', async () => {
    const user = userEvent.setup()
    renderHome()
    expect(
      screen.queryByRole('dialog', { name: 'Agent' })
    ).not.toBeInTheDocument()

    await user.click(await screen.findByRole('button', { name: 'Ask agent' }))
    const sheet = screen.getByRole('dialog', { name: 'Agent' })
    expect(within(sheet).getByLabelText('Ask the agent')).toHaveValue('')
    expect(screen.queryByRole('banner')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Close agent' }))
    expect(
      screen.queryByRole('dialog', { name: 'Agent' })
    ).not.toBeInTheDocument()
    expect(screen.getByRole('banner')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Open agent' }))
    expect(screen.getByRole('dialog', { name: 'Agent' })).toBeInTheDocument()
    await user.click(screen.getByTestId('agent-sheet-backdrop'))
    expect(
      screen.queryByRole('dialog', { name: 'Agent' })
    ).not.toBeInTheDocument()
  })

  it('keeps only the Send and Receive tiles', async () => {
    renderHome()
    const actions = await screen.findByRole('navigation', {
      name: 'Wallet actions',
    })
    expect(
      within(actions)
        .getAllByRole('button')
        .map((button) => button.textContent?.trim())
    ).toEqual(['Send', 'Receive'])
    expect(
      screen.queryByRole('button', { name: 'Swap' })
    ).not.toBeInTheDocument()
  })

  it('sends a token: validates the form and opens the review sheet', async () => {
    const user = userEvent.setup()
    vi.mocked(buildSolanaTransfer).mockResolvedValue(fakeSolanaRequest)
    renderHome()
    expect(await screen.findByText('SOL')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Send' }))
    const dialog = await screen.findByRole('dialog', { name: 'Send' })
    const tokens = await within(dialog).findByRole('group', {
      name: 'Token to send',
    })
    expect(within(tokens).getByRole('button', { name: /SOL/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    const review = within(dialog).getByRole('button', { name: 'Review' })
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

    await user.click(
      within(dialog).getByRole('button', { name: 'Back to networks' })
    )
    expect(within(dialog).getByText('Solana')).toBeInTheDocument()
    expect(
      within(dialog).queryByRole('img', { name: 'QR code of the address' })
    ).not.toBeInTheDocument()
  })

  it('opens settings from the header', async () => {
    const user = userEvent.setup()
    const { router } = renderHome()
    await user.click(await screen.findByRole('button', { name: 'Settings' }))
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(AppRoutes.settings)
    )
  })
})
