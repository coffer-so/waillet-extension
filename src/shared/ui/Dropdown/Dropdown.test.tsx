import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { Dropdown } from './Dropdown'

const renderDropdown = (onSelect = vi.fn()) =>
  render(
    <div>
      <p>outside</p>
      <Dropdown
        items={[
          { label: 'Settings', onSelect },
          { label: 'Reset wallet', onSelect: vi.fn(), tone: 'negative' },
        ]}
        label="Menu"
        trigger="Menu"
      />
    </div>
  )

describe('Dropdown', () => {
  it('opens a menu under its trigger and runs the selected item', async () => {
    const onSelect = vi.fn()
    renderDropdown(onSelect)
    const trigger = screen.getByRole('button', { name: 'Menu' })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    await userEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    await userEvent.click(screen.getByRole('menuitem', { name: 'Settings' }))
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('closes on an outside click', async () => {
    renderDropdown()
    await userEvent.click(screen.getByRole('button', { name: 'Menu' }))
    expect(screen.getByRole('menu')).toBeInTheDocument()
    fireEvent.pointerDown(screen.getByText('outside'))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('closes on Escape', async () => {
    renderDropdown()
    await userEvent.click(screen.getByRole('button', { name: 'Menu' }))
    expect(screen.getByRole('menu')).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })
})
