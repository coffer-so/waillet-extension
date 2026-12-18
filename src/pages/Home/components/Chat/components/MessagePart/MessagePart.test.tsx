import { render, screen } from '@testing-library/react'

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
    expect(Object.keys(PartRegistry)).toEqual([
      'notice',
      'portfolio',
      'positions',
      'priceChanges',
      'opportunities',
      'quotes',
      'suggestions',
      'builder',
      'transaction',
    ])
  })
})
