import { useState } from 'react'

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { Tabs } from './Tabs'

type Chain = 'solana' | 'avalanche'

const items: { value: Chain; label: string }[] = [
  { value: 'solana', label: 'Solana' },
  { value: 'avalanche', label: 'Avalanche' },
]

const Controlled = (props: { onChange: (value: Chain) => void }) => {
  const { onChange } = props
  const [value, setValue] = useState<Chain>('solana')
  return (
    <Tabs
      items={items}
      onChange={(next) => {
        setValue(next)
        onChange(next)
      }}
      value={value}
    />
  )
}

describe('Tabs', () => {
  it('calls onChange with the value and moves the indicator index', async () => {
    const onChange = vi.fn()
    render(<Controlled onChange={onChange} />)
    const track = screen.getByRole('tablist')
    expect(track.style.getPropertyValue('--tabs-active-index')).toBe('0')

    await userEvent.click(screen.getByRole('tab', { name: 'Avalanche' }))

    expect(onChange).toHaveBeenCalledWith('avalanche')
    expect(track.style.getPropertyValue('--tabs-active-index')).toBe('1')
    expect(screen.getByRole('tab', { name: 'Avalanche' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
  })
})
