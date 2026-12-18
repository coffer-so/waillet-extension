import { useState } from 'react'

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { Input } from './Input'

const Controlled = (props: { onValue: (value: string) => void }) => {
  const { onValue } = props
  const [value, setValue] = useState('')
  return (
    <Input
      aria-label="amount"
      inputMode="decimal"
      onChange={(event) => {
        setValue(event.target.value)
        onValue(event.target.value)
      }}
      value={value}
    />
  )
}

describe('Input', () => {
  it('turns a comma into a dot before onChange with inputMode decimal', async () => {
    const onValue = vi.fn()
    render(<Controlled onValue={onValue} />)
    await userEvent.type(screen.getByLabelText('amount'), '1,5')
    expect(onValue).toHaveBeenLastCalledWith('1.5')
    expect(screen.getByLabelText('amount')).toHaveValue('1.5')
  })

  it('leaves commas alone without inputMode decimal', async () => {
    const onChange = vi.fn()
    render(
      <Input aria-label="name" onChange={(e) => onChange(e.target.value)} />
    )
    await userEvent.type(screen.getByLabelText('name'), 'a,b')
    expect(onChange).toHaveBeenLastCalledWith('a,b')
  })
})
