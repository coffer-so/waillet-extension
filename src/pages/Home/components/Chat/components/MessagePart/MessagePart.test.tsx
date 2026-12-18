import { render, screen, within } from '@testing-library/react'

import { MessagePart } from './MessagePart'
import { PartRegistry } from './partRegistry'

describe('MessagePart', () => {
  it('renders text with its line breaks as plain text', () => {
    render(
      <MessagePart
        part={{ type: 'text', text: 'Line one\n**not bold**' }}
        role="assistant"
      />
    )
    const text = screen.getByText(/Line one/)
    expect(text.textContent).toBe('Line one\n**not bold**')
    expect(text.querySelector('strong')).toBeNull()
  })

  it('renders a proposal card through the registry with its status', () => {
    render(
      <MessagePart
        part={{
          type: 'data-proposal',
          id: 'proposal-1',
          data: {
            kind: 'transfer',
            amount: '0.1',
            token: 'SOL',
            recipient: '6Mu7kxw2hJgnHTXp8wnT8Tt6CsqPoFG7Ua2v3XmTy1Q8',
            receive: null,
            status: 'rejected',
          },
        }}
        role="assistant"
      />
    )
    const card = screen.getByRole('article', { name: 'Transfer' })
    expect(within(card).getByText('0.1 SOL')).toBeInTheDocument()
    expect(within(card).getByText('6Mu7…y1Q8')).toBeInTheDocument()
    expect(within(card).getByText('Rejected')).toBeInTheDocument()
  })

  it('renders a notice with its explorer link', () => {
    render(
      <MessagePart
        part={{
          type: 'data-notice',
          data: { text: 'Transaction confirmed.', href: 'https://x.test/tx' },
        }}
        role="assistant"
      />
    )
    expect(screen.getByText('Transaction confirmed.')).toBeInTheDocument()
    expect(screen.getByRole('link')).toHaveAttribute(
      'href',
      'https://x.test/tx'
    )
  })

  it('renders nothing for a data part that is not registered', () => {
    const { container } = render(
      <MessagePart
        part={
          { type: 'data-unknown', data: {} } as unknown as Parameters<
            typeof MessagePart
          >[0]['part']
        }
        role="assistant"
      />
    )
    expect(container).toBeEmptyDOMElement()
    expect(Object.keys(PartRegistry)).toEqual(['proposal', 'notice'])
  })
})
