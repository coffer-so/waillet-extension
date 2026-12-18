import { act, render, screen } from '@testing-library/react'

import { toast, Toaster } from './index'

describe('Toaster', () => {
  it('renders a toast with its title and description', async () => {
    render(<Toaster />)
    act(() => {
      toast.success('Transaction sent', {
        description: 'Waiting for confirmation',
      })
    })
    expect(await screen.findByText('Transaction sent')).toBeInTheDocument()
    expect(screen.getByText('Waiting for confirmation')).toBeInTheDocument()
  })
})
