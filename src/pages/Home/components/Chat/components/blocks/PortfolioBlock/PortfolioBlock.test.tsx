import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { walletUiReplySchema } from '@/shared/lib/walletUi'
import type { WalletUiBlockOf } from '@/shared/lib/walletUi'
import avalanchePortfolio from '@/shared/lib/walletUi/fixtures/avalanche-portfolio.json'
import solanaPortfolio from '@/shared/lib/walletUi/fixtures/solana-portfolio.json'
import unavailable from '@/shared/lib/walletUi/fixtures/unavailable.json'

import { PortfolioBlock } from './PortfolioBlock'

vi.mock('@/shared/api/queries/tokens/hooks', () => ({
  useTokenIconQuery: () => ({ data: null }),
}))

const portfolioOf = (fixture: unknown) => {
  const reply = walletUiReplySchema.parse(fixture)
  const block = reply.ui.blocks.find(
    (item): item is WalletUiBlockOf<'portfolio'> => item.type === 'portfolio'
  )
  if (!block) throw new Error('no portfolio block')
  return { chain: reply.ui.chain, block }
}

describe('PortfolioBlock', () => {
  it('shows the total and token rows with price and amount', () => {
    render(<PortfolioBlock {...portfolioOf(solanaPortfolio)} />)
    expect(screen.getByText('Total')).toBeInTheDocument()
    expect(screen.getAllByText('$153.50')).toHaveLength(1)
    expect(screen.getByText('$151.50')).toBeInTheDocument()
    expect(screen.getByText('1.01 SOL')).toBeInTheDocument()
    expect(screen.getByText('2 USDC')).toBeInTheDocument()
    expect(screen.getByText(/^\$150 · /)).toBeInTheDocument()
  })

  it('labels an incomplete total as known value and keeps unpriced rows as dashes', () => {
    render(<PortfolioBlock {...portfolioOf(avalanchePortfolio)} />)
    expect(screen.getByText('Known value')).toBeInTheDocument()
    expect(
      screen.getByText('$28.50', { selector: 'span:not([class*="primary"])' })
    ).toBeInTheDocument()
    expect(screen.getByText('1 unpriced token')).toBeInTheDocument()
    expect(screen.getByText('Partial')).toBeInTheDocument()
    expect(screen.getByText('Flagged')).toBeInTheDocument()
    expect(screen.getByText('No price')).toBeInTheDocument()
    expect(screen.getByText('—')).toBeInTheDocument()
  })

  it('says balances are unavailable without showing $0', () => {
    render(<PortfolioBlock {...portfolioOf(unavailable)} />)
    expect(
      screen.getByText('Balances are unavailable right now.')
    ).toBeInTheDocument()
    expect(screen.queryByText('$0.00')).not.toBeInTheDocument()
  })

  it('collapses long token lists', async () => {
    const { chain, block } = portfolioOf(solanaPortfolio)
    const [first] = block.tokens
    if (!first) throw new Error('no token')
    const tokens = Array.from({ length: 8 }, () => first)
    render(<PortfolioBlock block={{ ...block, tokens }} chain={chain} />)
    expect(screen.getAllByText('SOL')).toHaveLength(6)
    await userEvent.click(screen.getByRole('button', { name: 'Show all (8)' }))
    expect(screen.getAllByText('SOL')).toHaveLength(8)
  })
})
