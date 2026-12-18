import { render, screen } from '@testing-library/react'

import { walletUiReplySchema } from '@/shared/lib/walletUi'
import type { WalletUiBlockOf } from '@/shared/lib/walletUi'
import walletOpenUnavailable from '@/shared/lib/walletUi/fixtures/wallet-open-unavailable.json'
import walletOpen from '@/shared/lib/walletUi/fixtures/wallet-open.json'

import { OpportunitiesBlock } from './OpportunitiesBlock'

const opportunitiesOf = (fixture: unknown) => {
  const reply = walletUiReplySchema.parse(fixture)
  const block = reply.ui.blocks.find(
    (item): item is WalletUiBlockOf<'opportunities'> =>
      item.type === 'opportunities'
  )
  if (!block) throw new Error('no opportunities block')
  return block
}

describe('OpportunitiesBlock', () => {
  it('groups lending and DEX rows with APY, TVL and held marker', () => {
    render(
      <OpportunitiesBlock block={opportunitiesOf(walletOpen)} chain="solana" />
    )
    const headings = screen.getAllByRole('heading', { level: 4 })
    expect(headings.map((heading) => heading.textContent)).toEqual([
      'Lending',
      'DEX pools',
    ])
    expect(screen.getByText('Kamino Lend')).toBeInTheDocument()
    expect(screen.getByText('8.00% APY')).toBeInTheDocument()
    expect(screen.getByText('TVL $28.2M')).toBeInTheDocument()
    expect(screen.getByText('Held')).toBeInTheDocument()
    expect(screen.getByText('WSOL-USDC')).toBeInTheDocument()
    expect(screen.getByText(/^DefiLlama sample · /)).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('shows no data when the source is unavailable', () => {
    render(
      <OpportunitiesBlock
        block={opportunitiesOf(walletOpenUnavailable)}
        chain="solana"
      />
    )
    expect(screen.getByText('No data right now')).toBeInTheDocument()
  })
})
