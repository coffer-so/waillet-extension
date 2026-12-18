import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { ChatComposer } from './ChatComposer'

describe('ChatComposer', () => {
  it('fills and focuses the input from a draft and sends the edited text', async () => {
    const user = userEvent.setup()
    const onSend = vi.fn()
    const { rerender } = render(
      <ChatComposer draft={null} onSend={onSend} sending={false} />
    )
    const input = screen.getByLabelText('Ask the agent')
    expect(input).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()

    rerender(
      <ChatComposer
        draft={{ id: 1, text: 'Send ' }}
        onSend={onSend}
        sending={false}
      />
    )
    expect(input).toHaveValue('Send ')
    expect(input).toHaveFocus()

    await user.type(input, '1 SOL')
    await user.click(screen.getByRole('button', { name: 'Send' }))
    expect(onSend).toHaveBeenCalledWith('Send 1 SOL')
  })
})
