import { fireEvent, render, screen } from '@testing-library/react'

import { TokenIcon } from './TokenIcon'

describe('TokenIcon', () => {
  it('shows the image while it loads', () => {
    render(<TokenIcon imageUrl="https://example.com/usdc.png" symbol="USDC" />)
    expect(screen.getByRole('img', { name: 'USDC' })).toHaveAttribute(
      'src',
      'https://example.com/usdc.png'
    )
  })

  it('falls back to the first letter when the image fails', () => {
    render(
      <TokenIcon imageUrl="https://example.com/broken.png" symbol="usdc" />
    )
    fireEvent.error(screen.getByRole('img', { name: 'usdc' }))
    expect(screen.queryByRole('img', { name: 'usdc' })).not.toHaveAttribute(
      'src'
    )
    expect(screen.getByText('U')).toBeInTheDocument()
  })

  it('shows the first letter without an image', () => {
    render(<TokenIcon symbol="AVAX" />)
    expect(screen.getByText('A')).toBeInTheDocument()
  })
})
