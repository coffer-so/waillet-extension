import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { SolanaMints } from '@/shared/constants/tokens'
import type { TokenBalance } from '@/shared/types/chain'

import { useBalances } from '../../lib/useBalances'

import { SendModal } from './SendModal'

vi.mock('../../lib/useBalances', () => ({ useBalances: vi.fn() }))
vi.mock('@/providers/ModalProvider', () => ({
  useModal: () => ({ openModal: vi.fn(), closeModal: vi.fn() }),
}))

const ADDR = 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk'
const FAKE_USDC = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'

const token = (id: string, symbol: string, decimals = 6): TokenBalance => ({
  chain: 'solana',
  id,
  symbol,
  decimals,
  raw: 10n ** 12n,
})

const withBalances = (balances: TokenBalance[]) =>
  vi.mocked(useBalances).mockReturnValue({
    data: { status: 'ok', balances },
    loading: false,
    error: null,
    refetching: false,
    refetch: vi.fn(),
  } as unknown as ReturnType<typeof useBalances>)

const open = (asset: string) => {
  const client = new QueryClient()
  const form = () => (
    <QueryClientProvider client={client}>
      <SendModal
        address="owner"
        chain="solana"
        onClose={vi.fn()}
        prefill={{ recipient: ADDR, amount: '0.01', asset }}
      />
    </QueryClientProvider>
  )
  const { rerender } = render(form())
  return () => rerender(form())
}

describe('SendModal prefill', () => {
  it('fills amount, token and recipient', () => {
    withBalances([
      token('native', 'SOL', 9),
      token(FAKE_USDC, 'USDC'),
      token(SolanaMints.USDC, 'USDC'),
    ])
    open(SolanaMints.USDC)
    expect(screen.getByLabelText('Amount')).toHaveValue('0.01')
    expect(screen.getByLabelText('Recipient')).toHaveValue(ADDR)
    const pressed = screen
      .getAllByRole('button', { pressed: true })
      .map((item) => item.textContent)
    expect(pressed).toEqual(['USDC'])
    const buttons = screen.getAllByRole('button', { name: 'USDC' })
    expect(buttons[1]).toHaveAttribute('aria-pressed', 'true')
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'false')
  })

  it('selects native SOL', () => {
    withBalances([token(SolanaMints.USDC, 'USDC'), token('native', 'SOL', 9)])
    open('native')
    expect(screen.getByRole('button', { name: 'SOL' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
  })

  it('never falls back to another token', () => {
    withBalances([token('native', 'SOL', 9)])
    open(SolanaMints.USDC)
    expect(screen.getByRole('button', { name: 'SOL' })).toHaveAttribute(
      'aria-pressed',
      'false'
    )
    expect(
      screen.getByText('The token from your message is not available to send.')
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()
  })

  it('disables the draft if a manually selected asset disappears on refresh', async () => {
    const user = userEvent.setup()
    const sol = token('native', 'SOL', 9)
    withBalances([sol, token(SolanaMints.USDC, 'USDC')])
    const refresh = open('native')
    await user.click(screen.getByRole('button', { name: 'USDC' }))
    await user.type(screen.getByLabelText('Amount'), '2')
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled()

    withBalances([sol])
    refresh()
    expect(screen.queryByRole('button', { pressed: true })).toBeNull()
    expect(screen.getByLabelText('Amount')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'SOL' }))
    expect(screen.getByLabelText('Amount')).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()
  })
})
