import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { ModalProvider } from '@/providers/ModalProvider'
import { NetworkProvider } from '@/providers/NetworkProvider'
import type { ChainId, WalletAddresses } from '@/shared/types/chain'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { usePortfolio } from '../../lib/usePortfolio'

import { BalanceBar } from './BalanceBar'

vi.mock('@/pages/Home/lib/usePortfolio', () => ({ usePortfolio: vi.fn() }))

vi.mock('@/pages/Home/components/TokensModal', () => ({
  TokensModal: (props: { initialChain: ChainId }) => {
    const { initialChain } = props
    return <div role="dialog">{`Tokens modal ${initialChain}`}</div>
  },
}))

vi.mock('@/pages/Home/components/SendModal', () => ({
  SendModal: (props: { chain: ChainId; address: string }) => {
    const { chain, address } = props
    return <div role="dialog">{`Send modal ${chain} ${address}`}</div>
  },
}))

vi.mock('@/pages/Home/components/ReceiveModal', () => ({
  ReceiveModal: (props: { addresses: WalletAddresses }) => {
    const { addresses } = props
    return <div role="dialog">{`Receive modal ${addresses.avalanche}`}</div>
  },
}))

const portfolio = (overrides: Partial<ReturnType<typeof usePortfolio>>) => ({
  data: null,
  prices: null,
  loading: false,
  error: null,
  ...overrides,
})

const renderBar = (addresses: WalletAddresses | null = TEST_ADDRESSES) =>
  render(
    <NetworkProvider>
      <ModalProvider>
        <BalanceBar addresses={addresses} />
      </ModalProvider>
    </NetworkProvider>
  )

describe('BalanceBar', () => {
  beforeEach(() => {
    vi.mocked(usePortfolio).mockReturnValue(
      portfolio({ data: { total: 274, change: 30, changePercent: 12.3 } })
    )
  })

  it('shows the total with the 24h change', () => {
    renderBar()
    const total = screen.getByRole('region', { name: 'Total balance' })
    expect(within(total).getByText('$274.00')).toBeInTheDocument()
    expect(within(total).getByText('+12.30%')).toBeInTheDocument()
    expect(within(total).getByText('24h')).toBeInTheDocument()
  })

  it('shows a skeleton while loading', () => {
    vi.mocked(usePortfolio).mockReturnValue(portfolio({ loading: true }))
    renderBar()
    expect(
      screen.getByRole('region', { name: 'Loading total balance' })
    ).toHaveAttribute('aria-busy', 'true')
    expect(
      screen.queryByRole('region', { name: 'Total balance' })
    ).not.toBeInTheDocument()
  })

  it('shows a dash when the total is unavailable', () => {
    vi.mocked(usePortfolio).mockReturnValue(portfolio({ data: null }))
    renderBar()
    const total = screen.getByRole('region', { name: 'Total balance' })
    expect(within(total).getByText('—')).toBeInTheDocument()
    expect(within(total).queryByText('24h')).not.toBeInTheDocument()
  })

  it.each([
    ['Tokens', 'Tokens modal solana'],
    ['Send tokens', `Send modal solana ${TEST_ADDRESSES.solana}`],
    ['Receive', `Receive modal ${TEST_ADDRESSES.avalanche}`],
  ])('opens the right modal from %s', async (name, text) => {
    const user = userEvent.setup()
    renderBar()
    await user.click(screen.getByRole('button', { name }))
    expect(await screen.findByRole('dialog')).toHaveTextContent(text)
  })

  it('disables the actions without addresses', () => {
    renderBar(null)
    const actions = screen.getByRole('navigation', { name: 'Wallet actions' })
    within(actions)
      .getAllByRole('button')
      .forEach((button) => expect(button).toBeDisabled())
  })
})
