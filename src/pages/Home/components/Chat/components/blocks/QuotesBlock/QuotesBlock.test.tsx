import { render, screen } from '@testing-library/react'

import { walletUiReplySchema } from '@/shared/lib/walletUi'
import type { WalletUiBlockOf } from '@/shared/lib/walletUi'
import quotes from '@/shared/lib/walletUi/fixtures/quotes.json'

import { QuotesBlock } from './QuotesBlock'

const quotesBlock = () => {
  const reply = walletUiReplySchema.parse(quotes)
  const block = reply.ui.blocks.find(
    (item): item is WalletUiBlockOf<'quotes'> => item.type === 'quotes'
  )
  if (!block) throw new Error('no quotes block')
  return block
}

describe('QuotesBlock', () => {
  it('shows each route in decimal units and marks a missing one', () => {
    render(<QuotesBlock block={quotesBlock()} chain="solana" />)
    expect(screen.getByText('Quote · 0.1 SOL → USDC')).toBeInTheDocument()
    expect(screen.getByText('15 USDC')).toBeInTheDocument()
    expect(screen.getByText('Min 14.925')).toBeInTheDocument()
    expect(screen.getByText('No quote')).toBeInTheDocument()
    expect(screen.queryByText('Best')).not.toBeInTheDocument()
    expect(screen.getByText(/A quote is not a swap/)).toBeInTheDocument()
  })

  it('highlights the route with the larger output', () => {
    const block = quotesBlock()
    render(
      <QuotesBlock
        block={{
          ...block,
          routes: [
            { protocol: 'coffer', expected: '15', minimum: '14.925' },
            { protocol: 'jupiter', expected: '15.02', minimum: '14.94' },
          ],
        }}
        chain="solana"
      />
    )
    const best = screen.getByText('Best')
    expect(best.closest('li')).toHaveTextContent('Jupiter')
  })

  it('says no quote is available for empty routes', () => {
    render(
      <QuotesBlock block={{ ...quotesBlock(), routes: [] }} chain="solana" />
    )
    expect(screen.getByText('No quote available')).toBeInTheDocument()
  })
})
