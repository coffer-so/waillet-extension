import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { ListRow } from './ListRow'

describe('ListRow', () => {
  it('renders the trailing action as a separate button that does not click the row', async () => {
    const onRow = vi.fn()
    const onAction = vi.fn()
    render(
      <ListRow
        action={{ label: 'Buy SOL', icon: <span>+</span>, onClick: onAction }}
        avatar={<span>S</span>}
        onClick={onRow}
        primaryValue="12.5"
        secondaryValue="$1,200"
        subtitle="Solana"
        title="SOL"
      />
    )
    const action = screen.getByRole('button', { name: 'Buy SOL' })
    const row = screen.getByRole('button', { name: /SOL.*Solana/ })
    expect(row).not.toContainElement(action)

    await userEvent.click(action)
    expect(onAction).toHaveBeenCalledTimes(1)
    expect(onRow).not.toHaveBeenCalled()

    await userEvent.click(row)
    expect(onRow).toHaveBeenCalledTimes(1)
  })
})
