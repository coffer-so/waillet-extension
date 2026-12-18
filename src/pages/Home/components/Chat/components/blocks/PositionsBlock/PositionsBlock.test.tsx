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
  it('omits empty protocol and staking rows on both networks', () => {
    const { container } = render(
      <>
        <PositionsBlock
          block={{
            type: 'positions',
            sources: {
              coffer: { count: 0, usd: 0, items: [] },
              kamino: { count: 0, depositsUsd: 0, debtUsd: 0 },
              staking: null,
              indexed: null,
            },
          }}
          chain="solana"
        />
        <PositionsBlock
          block={{
            type: 'positions',
            sources: {
              aave: {
                collateralUsd8: '0',
                debtUsd8: '0',
                availableUsd8: '0',
                healthFactor: null,
              },
              uniswapNfts: '0',
            },
          }}
          chain="avalanche"
        />
      </>
    )
    expect(container).toBeEmptyDOMElement()
  })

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

describe('Aave reserves', () => {
  const sources = {
    aave: {
      collateralUsd8: '0',
      debtUsd8: '0',
      availableUsd8: '0',
      healthFactor: null,
    },
    aaveReserves: {
      USDC: { decimals: 6, supplied: '14999', borrowed: '0' },
      WAVAX: { decimals: 18, supplied: '0', borrowed: '1000000000000000' },
    },
    uniswapNfts: '0',
  } as const
  const fixture = (data: unknown) => ({
    ...avalanchePortfolio,
    ui: {
      ...avalanchePortfolio.ui,
      blocks: avalanchePortfolio.ui.blocks.map((b) =>
        b.type === 'positions' ? { ...b, sources: data } : b
      ),
    },
  })
  it('shows 14999 units as 0.014999 USDC despite zero collateral', () => {
    render(<PositionsBlock {...positionsOf(fixture(sources))} />)
    expect(screen.getByText('Aave supplied')).toBeInTheDocument()
    expect(screen.getByText('0.014999 USDC')).toBeInTheDocument()
    expect(screen.getByText('0.001 WAVAX')).toBeInTheDocument()
    expect(screen.queryByText('Aave collateral')).toBeNull()
  })
  it.each([
    { decimals: 18 },
    { supplied: '1.0' },
    { supplied: '-1' },
    { extra: 'no' },
  ])('checks each reserve %o', (altered) => {
    const data = {
      ...sources,
      aaveReserves: {
        ...sources.aaveReserves,
        USDC: { ...sources.aaveReserves.USDC, ...altered },
      },
    }
    expect(walletUiReplySchema.safeParse(fixture(data)).success).toBe(false)
  })
})
