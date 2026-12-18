import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { getChainAdapter } from '@/shared/chains'
import type { BalancesResult } from '@/shared/types/chain'
import { createFakeAdapter, TEST_ADDRESSES } from '@/test-utils/fakes'

import { Balances } from './Balances'

vi.mock('@/shared/chains', () => ({ getChainAdapter: vi.fn() }))

const unavailable: BalancesResult = {
  status: 'unavailable',
  reason: 'RPC timeout',
}

const renderBalances = (getBalances: () => Promise<BalancesResult>) => {
  vi.mocked(getChainAdapter).mockImplementation((chain) =>
    createFakeAdapter(chain, { getBalances })
  )
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <Balances address={TEST_ADDRESSES.solana} chain="solana" />
    </QueryClientProvider>
  )
}

describe('Balances', () => {
  it('renders token rows with formatted amounts', async () => {
    renderBalances(() => createFakeAdapter('solana').getBalances(''))
    expect(await screen.findByText('SOL')).toBeInTheDocument()
    expect(screen.getByText('1.5')).toBeInTheDocument()
    expect(screen.getByText('USDC')).toBeInTheDocument()
    expect(screen.getByText('42')).toBeInTheDocument()
  })

  it('shows skeletons while loading', () => {
    renderBalances(() => new Promise(() => undefined))
    expect(screen.getByLabelText('Loading balances')).toHaveAttribute(
      'aria-busy',
      'true'
    )
  })

  it('renders "Unavailable" with a retry instead of zeros', async () => {
    const user = userEvent.setup()
    const getBalances = vi
      .fn<() => Promise<BalancesResult>>()
      .mockResolvedValueOnce(unavailable)
      .mockImplementation(() => createFakeAdapter('solana').getBalances(''))
    renderBalances(getBalances)
    expect(await screen.findByText('Unavailable')).toBeInTheDocument()
    expect(screen.queryByText('0')).not.toBeInTheDocument()
    expect(screen.queryByText('SOL')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('SOL')).toBeInTheDocument()
    expect(getBalances).toHaveBeenCalledTimes(2)
  })

  it('treats a failed request as unavailable', async () => {
    renderBalances(() => Promise.reject(new Error('network down')))
    expect(await screen.findByText('Unavailable')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  })
})
