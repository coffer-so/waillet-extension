import { render, screen } from '@testing-library/react'

import { walletUiReplySchema } from '@/shared/lib/walletUi'
import type { WalletUiBlockOf } from '@/shared/lib/walletUi'
import avalanchePortfolio from '@/shared/lib/walletUi/fixtures/avalanche-portfolio.json'
import unavailable from '@/shared/lib/walletUi/fixtures/unavailable.json'
import walletOpen from '@/shared/lib/walletUi/fixtures/wallet-open.json'

import { PositionsBlock } from './PositionsBlock'

const positionsOf = (fixture: unknown) => {
  const reply = walletUiReplySchema.parse(fixture)
  const block = reply.ui.blocks.find(
    (item): item is WalletUiBlockOf<'positions'> => item.type === 'positions'
  )
  if (!block) throw new Error('no positions block')
  return { chain: reply.ui.chain, block }
}

describe('PositionsBlock', () => {
  it('shows Solana protocol and staking rows separately', () => {
    render(<PositionsBlock {...positionsOf(walletOpen)} />)
    expect(
      screen.getByRole('heading', { name: 'Protocols' })
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Staking' })).toBeInTheDocument()
    expect(screen.getByText('Coffer · 1 position')).toBeInTheDocument()
    expect(screen.getByText('SOL-USDC')).toBeInTheDocument()
    expect(screen.getByText('Kamino deposits')).toBeInTheDocument()
    expect(screen.getByText('$2.00')).toBeInTheDocument()
    expect(screen.getByText('orca · liquidity')).toBeInTheDocument()
    expect(screen.getByText('9hSR…GWBu · Initialized')).toBeInTheDocument()
    expect(screen.getByText('1 SOL')).toBeInTheDocument()
    expect(
      screen.getByText('Not included in the token total.')
    ).toBeInTheDocument()
  })

  it('shows Aave figures in USD and the Uniswap NFT caveat', () => {
    render(<PositionsBlock {...positionsOf(avalanchePortfolio)} />)
    expect(screen.getByText('$10')).toBeInTheDocument()
    expect(screen.getByText('$4')).toBeInTheDocument()
    expect(screen.getByText('$3.5')).toBeInTheDocument()
    expect(screen.getByText('2')).toBeInTheDocument()
    expect(screen.getByText('3 NFTs')).toBeInTheDocument()
    expect(
      screen.getByText('NFT ownership alone does not mean active liquidity.')
    ).toBeInTheDocument()
  })

  it('says positions are unavailable when every source is missing', () => {
    render(<PositionsBlock {...positionsOf(unavailable)} />)
    expect(
      screen.getByText('Positions are unavailable right now.')
    ).toBeInTheDocument()
  })
})
