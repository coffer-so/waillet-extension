import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { CopyableAddress } from './CopyableAddress'

describe('CopyableAddress', () => {
  it('shows the short form and copies the full value', async () => {
    const user = userEvent.setup()
    render(<CopyableAddress address="6Mu7abcdefghijkly1Q8" />)
    const button = screen.getByRole('button')
    expect(button).toHaveTextContent('6Mu7…y1Q8')
    await user.click(button)
    expect(await navigator.clipboard.readText()).toBe('6Mu7abcdefghijkly1Q8')
  })
})
