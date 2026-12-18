import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

import { SolanaMints } from '@/shared/constants/tokens'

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

  it('loads the logo for a known token and keeps the letter until it arrives', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      Response.json([
        { id: SolanaMints.wSOL, icon: 'https://icons.test/sol.webp' },
      ])
    )
    vi.stubGlobal('fetch', fetchMock)
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    render(
      <QueryClientProvider client={client}>
        <TokenIcon symbol="SOL" token={{ chain: 'solana', id: 'native' }} />
      </QueryClientProvider>
    )

    expect(screen.getByText('S')).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByRole('img', { name: 'SOL' })).toHaveAttribute(
        'src',
        'https://icons.test/sol.webp'
      )
    )
    vi.unstubAllGlobals()
  })

  it('keeps the letter for tokens without a mapped logo', () => {
    const fetchMock = vi.fn<typeof fetch>()
    vi.stubGlobal('fetch', fetchMock)
    const client = new QueryClient()

    render(
      <QueryClientProvider client={client}>
        <TokenIcon
          symbol="JOE"
          token={{
            chain: 'avalanche',
            id: '0x0000000000000000000000000000000000000001',
          }}
        />
      </QueryClientProvider>
    )

    expect(screen.getByText('J')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })
})
