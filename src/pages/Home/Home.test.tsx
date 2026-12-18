import { useEffect } from 'react'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'

import { NetworkProvider, useNetwork } from '@/providers/NetworkProvider'
import type { ChainChangeListener } from '@/providers/NetworkProvider'
import type { SessionContextValue } from '@/providers/SessionProvider'
import { getChainAdapter } from '@/shared/chains'
import { AppRoutes } from '@/shared/constants/routes'
import type { ChainId } from '@/shared/types/chain'
import { createFakeAdapter, TEST_ADDRESSES } from '@/test-utils/fakes'

import { Home } from './Home'

const session = vi.hoisted(() => ({
  current: null as SessionContextValue | null,
}))

vi.mock('@/providers/SessionProvider', () => ({
  useSession: () => session.current,
}))

vi.mock('@/shared/chains', () => ({ getChainAdapter: vi.fn() }))

vi.mock('@/pages/Home/components/Chat', () => ({
  Chat: () => <div data-testid="chat" />,
}))

const getBalances = vi.fn((chain: ChainId) =>
  createFakeAdapter(chain).getBalances('')
)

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
        <RouterProvider router={router} />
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
  })

  it('shows the active chain address and a Mainnet badge', async () => {
    renderHome()
    const header = await screen.findByRole('banner')
    expect(within(header).getByTitle(TEST_ADDRESSES.solana)).toBeInTheDocument()
    expect(within(header).getByText('HAgk…Kpqk')).toBeInTheDocument()
    expect(within(header).getByText('Mainnet')).toBeInTheDocument()
    expect(screen.getByTestId('chat')).toBeInTheDocument()
  })

  it('switching the tab changes the address and the balances query key', async () => {
    const user = userEvent.setup()
    const { client } = renderHome()
    expect(await screen.findByText('SOL')).toBeInTheDocument()
    expect(
      client.getQueryData(['balances', 'solana', TEST_ADDRESSES.solana])
    ).toBeDefined()

    await user.click(screen.getByRole('tab', { name: 'Avalanche' }))

    expect(
      await screen.findByTitle(TEST_ADDRESSES.avalanche)
    ).toBeInTheDocument()
    expect(screen.queryByTitle(TEST_ADDRESSES.solana)).not.toBeInTheDocument()
    expect(await screen.findByText('AVAX')).toBeInTheDocument()
    expect(
      client.getQueryData(['balances', 'avalanche', TEST_ADDRESSES.avalanche])
    ).toBeDefined()
    expect(getChainAdapter).toHaveBeenLastCalledWith('avalanche')
    expect(screen.getByRole('tab', { name: 'Avalanche' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
  })

  it('notifies onChainChange subscribers on a tab switch', async () => {
    const user = userEvent.setup()
    const listener = vi.fn()
    renderHome(listener)
    await user.click(await screen.findByRole('tab', { name: 'Avalanche' }))
    expect(listener).toHaveBeenCalledOnce()
    expect(listener).toHaveBeenCalledWith('avalanche')
  })

  it('locks from the header', async () => {
    const user = userEvent.setup()
    renderHome()
    await user.click(await screen.findByRole('button', { name: 'Lock' }))
    expect(session.current?.lock).toHaveBeenCalledOnce()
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
