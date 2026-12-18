import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { walletUiReplySchema } from '@/shared/lib/walletUi'
import fixture from '@/shared/lib/walletUi/fixtures/wallet-open.json'

import { WelcomeBubble } from './WelcomeBubble'

const showWelcome = (empty: boolean) => {
  const { answer, ui } = walletUiReplySchema.parse(fixture)
  const { chain } = ui
  const assets = ui.blocks.find((block) => block.type === 'portfolio')
  const prices = ui.blocks.find((block) => block.type === 'priceChanges')
  const rates = ui.blocks.find((block) => block.type === 'opportunities')
  if (!assets || !prices || !rates) throw new Error('incomplete fixture')
  if (empty)
    assets.tokens.forEach((token) => {
      token.amount = '0'
    })
  return render(
    <WelcomeBubble
      state={{
        phase: 'ready',
        anchor: null,
        answer,
        parts: [
          { type: 'data-portfolio', data: { chain, block: assets } },
          {
            type: 'data-priceChanges',
            data: { chain, block: prices, tokens: assets.tokens },
          },
          { type: 'data-opportunities', data: { chain, block: rates } },
        ],
      }}
    />
  )
}

describe('Wallet overview', () => {
  it('summarizes holdings in two rows and expands on demand', async () => {
    showWelcome(false)
    expect(screen.queryByText(fixture.answer)).not.toBeInTheDocument()
    expect(screen.getByText('Holdings')).toBeVisible()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(screen.getByText('Tokens')).not.toBeVisible()
    await userEvent.click(screen.getByText('Wallet details'))
    expect(screen.getByText('Tokens')).toBeVisible()
  })
  it('shows variable rates instead of zero balances', () => {
    showWelcome(true)
    expect(screen.getByText('Variable APY')).toBeVisible()
    expect(screen.queryByText('Holdings')).not.toBeInTheDocument()
    expect(screen.queryByText('0 SOL')).not.toBeInTheDocument()
  })
})
