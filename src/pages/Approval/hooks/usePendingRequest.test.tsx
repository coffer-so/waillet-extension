import type { ReactNode } from 'react'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'

import { sendToBackground } from '@/shared/lib/messaging/channels'
import type { PendingDappRequest } from '@/shared/lib/messaging/protocol'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { usePendingRequest } from './usePendingRequest'

vi.mock('@/shared/lib/messaging/channels', () => ({
  sendToBackground: vi.fn(),
}))

const request: PendingDappRequest = {
  id: 'req-1',
  chain: 'solana',
  method: 'connect',
  params: {},
  origin: 'https://app.example',
  tabId: 3,
  address: TEST_ADDRESSES.solana,
  createdAt: 1,
}

afterEach(() => {
  vi.clearAllMocks()
})

describe('usePendingRequest', () => {
  it('reads the request again after the session unlocks', async () => {
    vi.mocked(sendToBackground).mockResolvedValue({ request })
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const Wrapper = (props: { children: ReactNode }) => {
      const { children } = props
      return (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      )
    }
    const { result, rerender } = renderHook(
      (props: { enabled: boolean }) =>
        usePendingRequest('req-1', props.enabled),
      { initialProps: { enabled: true }, wrapper: Wrapper }
    )
    await waitFor(() => expect(result.current.data).toEqual(request))

    rerender({ enabled: false })
    vi.mocked(sendToBackground).mockResolvedValue({ request: null })
    rerender({ enabled: true })

    await waitFor(() => expect(result.current.data).toBeNull())
    expect(sendToBackground).toHaveBeenCalledTimes(2)
  })
})
