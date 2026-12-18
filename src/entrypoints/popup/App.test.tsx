import type { ReactNode } from 'react'

import { render, screen } from '@testing-library/react'

import { useSession } from '@/providers/SessionProvider'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { App } from './App'

vi.mock('@/providers/SessionProvider', () => ({
  useSession: vi.fn(),
  SessionProvider: (props: { children: ReactNode }) => props.children,
}))

describe('popup App', () => {
  it('routes an unknown hash to the expired notice', async () => {
    vi.mocked(useSession).mockReturnValue({
      status: 'unlocked',
      addresses: TEST_ADDRESSES,
      unlock: vi.fn(),
      lock: vi.fn(),
      createWallet: vi.fn(),
      resetWallet: vi.fn(),
    })
    window.location.hash = '#/nowhere'

    render(<App />)

    expect(await screen.findByText('Request expired')).toBeInTheDocument()
  })
})
