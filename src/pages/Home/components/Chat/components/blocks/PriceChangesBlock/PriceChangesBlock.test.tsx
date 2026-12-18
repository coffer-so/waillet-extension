import { render, screen } from '@testing-library/react'

import { walletUiReplySchema } from '@/shared/lib/walletUi'
import type { WalletUiBlockOf } from '@/shared/lib/walletUi'
import walletOpenUnavailable from '@/shared/lib/walletUi/fixtures/wallet-open-unavailable.json'
import walletOpen from '@/shared/lib/walletUi/fixtures/wallet-open.json'

import { PriceChangesBlock } from './PriceChangesBlock'

vi.mock('@/shared/api/queries/tokens/hooks', () => ({
  useTokenIconQuery: () => ({ data: null }),
}))

const changesOf = (fixture: unknown) => {
  const reply = walletUiReplySchema.parse(fixture)
  const block = reply.ui.blocks.find(
    (item): item is WalletUiBlockOf<'priceChanges'> =>
      item.type === 'priceChanges'
  )
  if (!block) throw new Error('no priceChanges block')
  return { chain: reply.ui.chain, block }
}

const tokensOf = (fixture: unknown) => {
  const reply = walletUiReplySchema.parse(fixture)
  const block = reply.ui.blocks.find(
    (item): item is WalletUiBlockOf<'portfolio'> => item.type === 'portfolio'
  )
  const [sol] = block?.tokens ?? []
  if (!block || !sol) throw new Error('no portfolio block')
  return [
    ...block.tokens,
    {
      ...sol,
      symbol: 'JUP',
      asset: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
      program: 'spl' as const,
    },
  ]
}

describe('PriceChangesBlock', () => {
  it('shows signed changes with then and now prices', () => {
    render(
      <PriceChangesBlock
        {...changesOf(walletOpen)}
        tokens={tokensOf(walletOpen)}
      />
    )
    expect(screen.getByText('SOL')).toBeInTheDocument()
    expect(screen.getByText('+25.00%')).toHaveClass(/positive/)
    expect(screen.getByText('$120 → $150')).toBeInTheDocument()
    expect(screen.getByText('0.00%')).toBeInTheDocument()
    expect(screen.getAllByText(/→ .*\d{2}:\d{2}$/)).toHaveLength(2)
  })

  it('keeps a priced asset without history as a dash', () => {
    render(
      <PriceChangesBlock
        {...changesOf(walletOpen)}
        tokens={tokensOf(walletOpen)}
      />
    )
    expect(screen.getByText('JUP')).toBeInTheDocument()
    expect(screen.getByText('—')).toBeInTheDocument()
  })

  it('shows no data when the list is empty', () => {
    render(<PriceChangesBlock {...changesOf(walletOpenUnavailable)} />)
    expect(screen.getByText('No data right now')).toBeInTheDocument()
  })
})
