import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'

import { ReviewCopyDictionary } from '@/features/ActionReview/constants'
import { ModalProvider } from '@/providers/ModalProvider'
import { useSession } from '@/providers/SessionProvider'
import type {
  SessionContextValue,
  SessionStatus,
} from '@/providers/SessionProvider'
import { getChainAdapter } from '@/shared/chains'
import { AppRoutes, approvePath } from '@/shared/constants/routes'
import { sendToBackground } from '@/shared/lib/messaging/channels'
import { Channel, RpcError } from '@/shared/lib/messaging/protocol'
import type {
  ApprovalMessage,
  PendingDappRequest,
} from '@/shared/lib/messaging/protocol'
import { withKeys } from '@/shared/lib/session/withKeys'
import type { DerivedKeys } from '@/shared/types/chain'
import type { ChainAdapter, ExecuteResult } from '@/shared/types/review'
import { createFakeAdapter, fakeKeys, TEST_ADDRESSES } from '@/test-utils/fakes'

import { Approval } from './Approval'
import { ApprovalCopyDictionary } from './constants'

vi.mock('@/shared/chains', () => ({ getChainAdapter: vi.fn() }))
vi.mock('@/shared/lib/session/withKeys', () => ({ withKeys: vi.fn() }))
vi.mock('@/shared/lib/session/assertUnlocked', () => ({
  assertUnlocked: vi.fn(async () => {}),
}))
vi.mock('@/providers/SessionProvider', () => ({ useSession: vi.fn() }))
vi.mock('@/shared/lib/messaging/channels', () => ({
  sendToBackground: vi.fn(),
}))

const origin = 'https://app.example'

const pending = (
  overrides: Partial<PendingDappRequest> = {}
): PendingDappRequest => ({
  id: 'req-1',
  chain: 'solana',
  method: 'connect',
  params: {},
  origin,
  tabId: 3,
  address: TEST_ADDRESSES.solana,
  createdAt: 1,
  ...overrides,
})

let remembered = true

const forgetRequest = () => {
  remembered = false
}

const answers = () =>
  vi
    .mocked(sendToBackground)
    .mock.calls.map(([, data]) => data as ApprovalMessage)
    .filter((message) => message.op === 'answer')

const setup = (
  options: {
    request?: PendingDappRequest | null
    status?: SessionStatus
    adapter?: Partial<ChainAdapter>
    answerOk?: boolean
  } = {}
) => {
  const { request = pending(), status = 'unlocked', answerOk = true } = options
  const session: SessionContextValue = {
    status,
    addresses: status === 'noWallet' ? null : TEST_ADDRESSES,
    unlock: vi.fn(async () => {}),
    lock: vi.fn(async () => {}),
    createWallet: vi.fn(async () => {}),
    resetWallet: vi.fn(async () => {}),
  }
  vi.mocked(useSession).mockReturnValue(session)
  vi.mocked(sendToBackground).mockImplementation(async (_channel, data) =>
    (data as ApprovalMessage).op === 'get'
      ? { request: remembered ? request : null }
      : { ok: answerOk }
  )
  const adapter = createFakeAdapter(request?.chain ?? 'solana', options.adapter)
  vi.mocked(getChainAdapter).mockReturnValue(adapter)
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createMemoryRouter(
    [{ path: AppRoutes.approve, element: <Approval /> }],
    { initialEntries: [approvePath('req-1')] }
  )
  render(
    <QueryClientProvider client={client}>
      <ModalProvider>
        <RouterProvider router={router} />
      </ModalProvider>
    </QueryClientProvider>
  )
  return { session, adapter }
}

beforeEach(() => {
  remembered = true
  vi.mocked(withKeys).mockImplementation(
    async <T,>(run: (keys: DerivedKeys) => Promise<T>) => run(fakeKeys)
  )
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('Approval', () => {
  it('shows origin, chain and address for a connect request and approves it', async () => {
    setup()

    expect(await screen.findByText(origin)).toBeInTheDocument()
    expect(screen.getByText('Solana')).toBeInTheDocument()
    expect(screen.getByTitle(TEST_ADDRESSES.solana)).toBeInTheDocument()
    expect(sendToBackground).toHaveBeenCalledWith(Channel.approval, {
      op: 'get',
      id: 'req-1',
    })

    await userEvent.click(
      screen.getByRole('button', { name: ApprovalCopyDictionary.approve })
    )

    await waitFor(() =>
      expect(answers()).toEqual([
        {
          op: 'answer',
          id: 'req-1',
          result: { accounts: [TEST_ADDRESSES.solana] },
        },
      ])
    )
  })

  it('answers an EVM connect with the Avalanche address', async () => {
    setup({
      request: pending({
        chain: 'avalanche',
        method: 'eth_requestAccounts',
        params: [],
        address: TEST_ADDRESSES.avalanche,
      }),
    })

    expect(await screen.findByText('Avalanche')).toBeInTheDocument()
    await userEvent.click(
      screen.getByRole('button', { name: ApprovalCopyDictionary.approve })
    )

    await waitFor(() =>
      expect(answers()[0]).toEqual({
        op: 'answer',
        id: 'req-1',
        result: { accounts: [TEST_ADDRESSES.avalanche] },
      })
    )
  })

  it('rejects a connect request with 4001', async () => {
    setup()

    await userEvent.click(
      await screen.findByRole('button', { name: ApprovalCopyDictionary.reject })
    )

    await waitFor(() =>
      expect(answers()).toEqual([
        { op: 'answer', id: 'req-1', error: RpcError.userRejected },
      ])
    )
  })

  it('shows Request expired without a Sign button for an unknown id', async () => {
    setup({ request: null })

    expect(
      await screen.findByText(ApprovalCopyDictionary.expired)
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: ReviewCopyDictionary.sign })
    ).not.toBeInTheDocument()
    expect(answers()).toEqual([])
  })

  it('shows the inline Unlock first when the session is locked', async () => {
    setup({ status: 'locked' })

    expect(await screen.findByLabelText('Password')).toBeInTheDocument()
    expect(sendToBackground).not.toHaveBeenCalled()
    expect(
      screen.queryByRole('button', { name: ApprovalCopyDictionary.approve })
    ).not.toBeInTheDocument()
  })

  it('answers 4100 and shows a notice when there is no wallet', async () => {
    setup({ status: 'noWallet' })

    expect(
      await screen.findByText(ApprovalCopyDictionary.noWallet)
    ).toBeInTheDocument()
    await waitFor(() =>
      expect(answers()).toEqual([
        { op: 'answer', id: 'req-1', error: RpcError.unauthorized },
      ])
    )
  })

  it('signs a dApp transaction and answers with the submitted signature', async () => {
    const { adapter } = setup({
      request: pending({
        method: 'signAndSendTransaction',
        params: { transaction: 'AQ==' },
      }),
    })
    const execute = vi.spyOn(adapter, 'execute')

    await userEvent.click(
      await screen.findByRole('button', { name: ReviewCopyDictionary.sign })
    )

    await waitFor(() =>
      expect(answers()).toEqual([
        { op: 'answer', id: 'req-1', result: { signature: 'fakeSig' } },
      ])
    )
    expect(execute).toHaveBeenCalledWith(
      {
        kind: 'solana.transaction',
        source: { type: 'dapp', origin, requestId: 'req-1' },
        transaction: 'AQ==',
        submit: true,
      },
      fakeKeys
    )
  })

  it('reviews signAllTransactions one sheet at a time and answers once', async () => {
    let signed = 0
    const { adapter } = setup({
      request: pending({
        method: 'signAllTransactions',
        params: { transactions: ['AQ==', 'Ag=='] },
      }),
      adapter: {
        execute: async (): Promise<ExecuteResult> => {
          signed += 1
          return {
            kind: 'solana.signed',
            signedTransaction: `signed-${signed}`,
          }
        },
        confirm: async () => 'unknown',
      },
    })
    const review = vi.spyOn(adapter, 'review')

    expect(await screen.findByText('1 / 2')).toBeInTheDocument()
    await userEvent.click(
      await screen.findByRole('button', { name: ReviewCopyDictionary.sign })
    )

    expect(await screen.findByText('2 / 2')).toBeInTheDocument()
    expect(answers()).toEqual([])
    await waitFor(() => expect(review).toHaveBeenCalledTimes(2))
    expect(review.mock.calls[1]?.[0]).toMatchObject({ transaction: 'Ag==' })
    await userEvent.click(
      await screen.findByRole('button', { name: ReviewCopyDictionary.sign })
    )

    await waitFor(() =>
      expect(answers()).toEqual([
        {
          op: 'answer',
          id: 'req-1',
          result: { signedTransactions: ['signed-1', 'signed-2'] },
        },
      ])
    )
  })

  it('rejects the whole signAllTransactions request when one sheet is rejected', async () => {
    setup({
      request: pending({
        method: 'signAllTransactions',
        params: { transactions: ['AQ==', 'Ag=='] },
      }),
      adapter: {
        execute: async () => ({
          kind: 'solana.signed',
          signedTransaction: 'signed',
        }),
        confirm: async () => 'unknown',
      },
    })

    await userEvent.click(
      await screen.findByRole('button', { name: ReviewCopyDictionary.sign })
    )
    expect(await screen.findByText('2 / 2')).toBeInTheDocument()
    await userEvent.click(
      await screen.findByRole('button', { name: ReviewCopyDictionary.reject })
    )

    await waitFor(() =>
      expect(answers()).toEqual([
        { op: 'answer', id: 'req-1', error: RpcError.userRejected },
      ])
    )
  })

  it('aborts with Request expired and no signature when the background forgot the request', async () => {
    const request = pending({
      method: 'signAndSendTransaction',
      params: { transaction: 'AQ==' },
    })
    const { adapter } = setup({ request })
    const execute = vi.spyOn(adapter, 'execute')
    const sign = await screen.findByRole('button', {
      name: ReviewCopyDictionary.sign,
    })
    await waitFor(() => expect(sign).toBeEnabled())
    forgetRequest()

    await userEvent.click(sign)

    expect(
      await screen.findByText(ApprovalCopyDictionary.expired)
    ).toBeInTheDocument()
    expect(withKeys).not.toHaveBeenCalled()
    expect(execute).not.toHaveBeenCalled()
    expect(answers()).toEqual([])
    expect(
      screen.queryByRole('button', { name: ReviewCopyDictionary.sign })
    ).not.toBeInTheDocument()
  })

  it('re-checks the request before each signAllTransactions item', async () => {
    const { adapter } = setup({
      request: pending({
        method: 'signAllTransactions',
        params: { transactions: ['AQ==', 'Ag=='] },
      }),
      adapter: {
        execute: async () => ({
          kind: 'solana.signed',
          signedTransaction: 'signed',
        }),
        confirm: async () => 'unknown',
      },
    })
    const execute = vi.spyOn(adapter, 'execute')

    await userEvent.click(
      await screen.findByRole('button', { name: ReviewCopyDictionary.sign })
    )
    expect(await screen.findByText('2 / 2')).toBeInTheDocument()
    const sign = await screen.findByRole('button', {
      name: ReviewCopyDictionary.sign,
    })
    await waitFor(() => expect(sign).toBeEnabled())
    forgetRequest()
    await userEvent.click(sign)

    expect(
      await screen.findByText(ApprovalCopyDictionary.expired)
    ).toBeInTheDocument()
    expect(execute).toHaveBeenCalledTimes(1)
    expect(answers()).toEqual([])
  })

  it('shows Request expired instead of Done when the background refuses the answer', async () => {
    setup({ answerOk: false })

    await userEvent.click(
      await screen.findByRole('button', {
        name: ApprovalCopyDictionary.approve,
      })
    )

    expect(
      await screen.findByText(ApprovalCopyDictionary.expired)
    ).toBeInTheDocument()
    expect(
      screen.queryByText(ApprovalCopyDictionary.answered)
    ).not.toBeInTheDocument()
  })

  it('shows Request expired when a signed answer is refused', async () => {
    setup({
      request: pending({
        method: 'signAndSendTransaction',
        params: { transaction: 'AQ==' },
      }),
      answerOk: false,
    })

    await userEvent.click(
      await screen.findByRole('button', { name: ReviewCopyDictionary.sign })
    )

    expect(
      await screen.findByText(ApprovalCopyDictionary.expired)
    ).toBeInTheDocument()
    expect(
      screen.queryByText(ApprovalCopyDictionary.answered)
    ).not.toBeInTheDocument()
  })

  it('answers 4100 for an EVM transaction from another account', async () => {
    setup({
      request: pending({
        chain: 'avalanche',
        method: 'eth_sendTransaction',
        params: [
          {
            from: '0x794a61358D6845594F94dc1DB02A252b5b4814aD',
            to: '0x794a61358D6845594F94dc1DB02A252b5b4814aD',
          },
        ],
        address: TEST_ADDRESSES.avalanche,
      }),
    })

    await waitFor(() =>
      expect(answers()).toEqual([
        { op: 'answer', id: 'req-1', error: RpcError.unauthorized },
      ])
    )
    expect(
      screen.queryByRole('button', { name: ReviewCopyDictionary.sign })
    ).not.toBeInTheDocument()
  })
})
