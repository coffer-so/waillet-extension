import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { walletUiReplySchema } from '@/shared/lib/walletUi'
import solanaPortfolio from '@/shared/lib/walletUi/fixtures/solana-portfolio.json'

import { SuggestionsBlock } from './SuggestionsBlock'

const items = walletUiReplySchema.parse(solanaPortfolio).suggestions

const base = {
  block: { type: 'suggestions', source: 'suggestions', control: 'prefill' },
  chain: 'solana',
} as const

describe('SuggestionsBlock', () => {
  it('prefills the composer on click without submitting', async () => {
    const onPrefill = vi.fn()
    render(<SuggestionsBlock {...base} items={items} onPrefill={onPrefill} />)
    await userEvent.click(
      screen.getByRole('button', { name: 'Quote 0.1 SOL to USDC' })
    )
    expect(onPrefill).toHaveBeenCalledExactlyOnceWith('Quote 0.1 SOL to USDC')
    expect(screen.getAllByRole('button')).toHaveLength(3)
    expect(screen.queryByText('Example')).not.toBeInTheDocument()
  })

  it('marks demo suggestions as examples', () => {
    render(
      <SuggestionsBlock
        {...base}
        items={[{ command: 'Balance', demo: true }]}
        onPrefill={vi.fn()}
      />
    )
    expect(screen.getByText('Example')).toBeInTheDocument()
  })
})
