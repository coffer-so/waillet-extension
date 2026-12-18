import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { Button } from './Button'

describe('Button', () => {
  it('is disabled, busy and shows a spinner while loading', async () => {
    const onClick = vi.fn()
    render(
      <Button loading onClick={onClick}>
        Sign
      </Button>
    )
    const button = screen.getByRole('button', { name: /sign/i })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')
    expect(
      within(button).getByRole('status', { name: 'Loading' })
    ).toBeInTheDocument()
    await userEvent.click(button)
    expect(onClick).not.toHaveBeenCalled()
  })

  it('renders as a link when as is a', () => {
    render(
      <Button as="a" href="https://example.com">
        Open
      </Button>
    )
    expect(screen.getByRole('link', { name: 'Open' })).toHaveAttribute(
      'href',
      'https://example.com'
    )
  })
})
