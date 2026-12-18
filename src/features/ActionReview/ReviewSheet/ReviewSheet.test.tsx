import type { ReactNode } from 'react'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { useSession } from '@/providers/SessionProvider'
import type { SessionContextValue } from '@/providers/SessionProvider'
import { getChainAdapter } from '@/shared/chains'
import { LockedError, StaleReviewError } from '@/shared/lib/errors'
import { assertUnlocked } from '@/shared/lib/session/assertUnlocked'
import { withKeys } from '@/shared/lib/session/withKeys'
import type { DerivedKeys } from '@/shared/types/chain'
import type {
  ChainAdapter,
  Confirmation,
  Review,
  SignRequest,
  WarningCode,
} from '@/shared/types/review'
import {
  createFakeAdapter,
  fakeKeys,
  fakeReview,
  TEST_ADDRESSES,
} from '@/test-utils/fakes'

import {
  ReasonDictionary,
  ReviewCopyDictionary,
  SignedContentDictionary,
  ReviewTitleDictionary,
  UnlockCopyDictionary,
  WarningDictionary,
} from '../constants'

import { ReviewSheet } from './ReviewSheet'

vi.mock('@/shared/chains', () => ({ getChainAdapter: vi.fn() }))
vi.mock('@/shared/lib/session/withKeys', () => ({ withKeys: vi.fn() }))
vi.mock('@/shared/lib/session/assertUnlocked', () => ({
  assertUnlocked: vi.fn(async () => {}),
}))
vi.mock('@/providers/SessionProvider', () => ({ useSession: vi.fn() }))

const request: SignRequest = {
  kind: 'solana.transaction',
  source: { type: 'agent', chatSession: 'chat-1' },
  transaction: 'AQ==',
  submit: true,
}

const createDeferred = <T,>() => {
  let resolve: (value: T) => void = () => {}
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

const session: SessionContextValue = {
  status: 'unlocked',
  addresses: TEST_ADDRESSES,
  unlock: vi.fn(async () => {}),
  lock: vi.fn(async () => {}),
  createWallet: vi.fn(async () => {}),
  resetWallet: vi.fn(async () => {}),
}

const useAdapter = (overrides: Partial<ChainAdapter> = {}) => {
  const adapter = createFakeAdapter('solana', overrides)
  vi.mocked(getChainAdapter).mockReturnValue(adapter)
  return adapter
}

const reviewWith =
  (overrides: Partial<Review>) => async (next: SignRequest) => ({
    ...fakeReview(next, 'solana'),
    ...overrides,
  })

const renderSheet = (
  props: Partial<Parameters<typeof ReviewSheet>[0]> = {}
) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const Wrapper = (wrapperProps: { children: ReactNode }) => {
    const { children } = wrapperProps
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
  const handlers = {
    onReject: vi.fn(),
    onClose: vi.fn(),
    onExecuted: vi.fn(),
    onComplete: vi.fn(),
  }
  render(
    <ReviewSheet request={request} variant="page" {...handlers} {...props} />,
    { wrapper: Wrapper }
  )
  return handlers
}

const signButton = () =>
  screen.findByRole('button', { name: ReviewCopyDictionary.sign })

beforeEach(() => {
  vi.mocked(useSession).mockReturnValue(session)
  vi.mocked(withKeys).mockImplementation(
    async <T,>(run: (keys: DerivedKeys) => Promise<T>) => run(fakeKeys)
  )
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('ReviewSheet', () => {
  it('renders the title, the hero amount and rows built from the review', async () => {
    const adapter = useAdapter()
    const review = vi.spyOn(adapter, 'review')
    renderSheet()

    expect(
      screen.getByText(ReviewTitleDictionary['solana.transaction'])
    ).toBeInTheDocument()
    expect(await screen.findByText('-1 USDC')).toBeInTheDocument()
    expect(
      screen.getByText(ReviewCopyDictionary.networkFee)
    ).toBeInTheDocument()
    expect(screen.getByText('0.000005 SOL')).toBeInTheDocument()
    expect(screen.getByText('Solana')).toBeInTheDocument()
    expect(screen.getByText(ReviewCopyDictionary.agent)).toBeInTheDocument()
    expect(review).toHaveBeenCalledWith(request, TEST_ADDRESSES.solana)
    expect(await signButton()).toBeEnabled()
  })

  it('disables Sign and shows the reason when the request would fail', async () => {
    useAdapter({
      review: reviewWith({
        status: 'wouldFail',
        undeterminedReason: 'signInDomainMismatch',
      }),
    })
    renderSheet()

    expect(
      await screen.findByText(ReasonDictionary.signInDomainMismatch)
    ).toBeInTheDocument()
    expect(await signButton()).toBeDisabled()
  })

  it('requires the I understand switch for an undetermined review', async () => {
    useAdapter({
      review: reviewWith({
        status: 'undetermined',
        undeterminedReason: 'lookupTableUnavailable',
      }),
    })
    renderSheet()

    expect(
      await screen.findByText(ReasonDictionary.lookupTableUnavailable)
    ).toBeInTheDocument()
    expect(await signButton()).toBeDisabled()

    await userEvent.click(
      screen.getByRole('switch', { name: ReviewCopyDictionary.understand })
    )

    expect(await signButton()).toBeEnabled()
  })

  it('shows the decoded text of a message request', async () => {
    useAdapter()
    renderSheet({
      request: {
        kind: 'solana.message',
        source: {
          type: 'dapp',
          origin: 'https://app.example',
          requestId: 'r1',
        },
        message: btoa('Welcome to app.example'),
      },
    })

    expect(
      await screen.findByText('Welcome to app.example')
    ).toBeInTheDocument()
    expect(await signButton()).toBeInTheDocument()
  })

  it('warns when a message is not readable text and shows its hex', async () => {
    useAdapter()
    renderSheet({
      request: {
        kind: 'solana.message',
        source: {
          type: 'dapp',
          origin: 'https://app.example',
          requestId: 'r1',
        },
        message: btoa(String.fromCharCode(0, 1, 2, 255)),
      },
    })

    expect(
      await screen.findByText(SignedContentDictionary.notReadable)
    ).toBeInTheDocument()
    expect(screen.getByText('0x000102ff')).toBeInTheDocument()
  })

  it('shows the full spender address with its contract name', async () => {
    const pool = '0x794a61358D6845594F94dc1DB02A252b5b4814aD'
    useAdapter({
      review: reviewWith({
        effects: [
          {
            type: 'approval',
            token: {
              chain: 'avalanche',
              id: '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E',
              symbol: 'USDC',
              decimals: 6,
            },
            spender: pool,
            amount: 5_000_000n,
          },
        ],
      }),
    })
    renderSheet()

    expect(await screen.findByText(pool)).toBeInTheDocument()
    expect(screen.getByText('Aave V3 Pool')).toBeInTheDocument()
  })

  it('maps every warning code to its copy', async () => {
    const warnings = Object.keys(WarningDictionary) as WarningCode[]
    useAdapter({ review: reviewWith({ warnings }) })
    renderSheet()

    for (const code of warnings) {
      expect(
        await screen.findByText(WarningDictionary[code])
      ).toBeInTheDocument()
    }
  })

  it('signs once through withKeys and shows pending, then confirmed with a link', async () => {
    const confirmation = createDeferred<Confirmation>()
    const adapter = useAdapter({ confirm: () => confirmation.promise })
    const execute = vi.spyOn(adapter, 'execute')
    const handlers = renderSheet()

    const sign = await signButton()
    await userEvent.click(sign)
    await userEvent.click(sign)

    expect(await screen.findByText('Pending')).toBeInTheDocument()
    expect(withKeys).toHaveBeenCalledTimes(1)
    expect(execute).toHaveBeenCalledTimes(1)
    expect(execute).toHaveBeenCalledWith(request, fakeKeys)
    expect(handlers.onExecuted).toHaveBeenCalledWith({
      kind: 'solana.submitted',
      signature: 'fakeSig',
    })
    expect(
      screen.getByRole('link', { name: ReviewCopyDictionary.explorer })
    ).toHaveAttribute('href', 'https://solscan.io/tx/fakeSig')

    await act(async () => confirmation.resolve('confirmed'))

    expect(await screen.findByText('Confirmed')).toBeInTheDocument()
    expect(handlers.onComplete).toHaveBeenCalledWith({
      result: { kind: 'solana.submitted', signature: 'fakeSig' },
      confirmation: 'confirmed',
    })
  })

  it('shows a failed state when the transaction fails on chain', async () => {
    useAdapter({ confirm: async () => 'failed' })
    renderSheet()

    await userEvent.click(await signButton())

    expect(await screen.findByText('Failed')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: ReviewCopyDictionary.explorer })
    ).toBeInTheDocument()
  })

  it('shows Unlock inline on LockedError and never calls execute', async () => {
    const adapter = useAdapter()
    const execute = vi.spyOn(adapter, 'execute')
    vi.mocked(withKeys).mockRejectedValue(new LockedError())
    renderSheet()

    await userEvent.click(await signButton())

    expect(
      await screen.findByLabelText(UnlockCopyDictionary.password)
    ).toBeInTheDocument()
    expect(execute).not.toHaveBeenCalled()
    expect(await signButton()).toBeDisabled()

    await userEvent.type(
      screen.getByLabelText(UnlockCopyDictionary.password),
      'password-1'
    )
    await userEvent.click(
      screen.getByRole('button', { name: UnlockCopyDictionary.unlock })
    )

    expect(session.unlock).toHaveBeenCalledWith('password-1')
    await waitFor(() =>
      expect(
        screen.queryByLabelText(UnlockCopyDictionary.password)
      ).not.toBeInTheDocument()
    )
    expect(await signButton()).toBeEnabled()
  })

  it('checks the lock right before execute and fails closed when it expired', async () => {
    const adapter = useAdapter()
    const execute = vi.spyOn(adapter, 'execute')
    vi.mocked(assertUnlocked).mockRejectedValueOnce(new LockedError())
    renderSheet()

    await userEvent.click(await signButton())

    expect(
      await screen.findByLabelText(UnlockCopyDictionary.password)
    ).toBeInTheDocument()
    expect(assertUnlocked).toHaveBeenCalledTimes(1)
    expect(execute).not.toHaveBeenCalled()
  })

  it('does not sign when beforeSign throws', async () => {
    const adapter = useAdapter()
    const execute = vi.spyOn(adapter, 'execute')
    const beforeSign = vi.fn(async () => {
      throw new Error('gone')
    })
    renderSheet({ beforeSign })

    await userEvent.click(await signButton())

    await waitFor(() => expect(beforeSign).toHaveBeenCalledTimes(1))
    expect(withKeys).not.toHaveBeenCalled()
    expect(execute).not.toHaveBeenCalled()
  })

  it('re-runs an expired review before enabling Sign', async () => {
    const second = createDeferred<Review>()
    const review = vi
      .fn<ChainAdapter['review']>()
      .mockImplementationOnce(async (next) => ({
        ...fakeReview(next, 'solana'),
        reviewedAt: Date.now() - 61_000,
      }))
      .mockImplementationOnce(() => second.promise)
    useAdapter({ review })
    renderSheet()

    await waitFor(() => expect(review).toHaveBeenCalledTimes(2))
    expect(await signButton()).toBeDisabled()

    await act(async () => second.resolve(fakeReview(request, 'solana')))

    await waitFor(async () => expect(await signButton()).toBeEnabled())
    expect(review).toHaveBeenLastCalledWith(request, TEST_ADDRESSES.solana)
  })

  it('re-reviews after a stale execute and waits for a fresh Sign', async () => {
    const execute = vi
      .fn<ChainAdapter['execute']>()
      .mockRejectedValueOnce(new StaleReviewError())
    const adapter = useAdapter({ execute })
    const review = vi.spyOn(adapter, 'review')
    renderSheet()

    await userEvent.click(await signButton())

    expect(
      await screen.findByText(ReviewCopyDictionary.refreshed)
    ).toBeInTheDocument()
    await waitFor(() => expect(review).toHaveBeenCalledTimes(2))
    expect(execute).toHaveBeenCalledTimes(1)
    expect(await signButton()).toBeEnabled()
  })

  it('answers Reject through onReject', async () => {
    useAdapter()
    const handlers = renderSheet({ variant: 'modal' })

    await userEvent.click(
      await screen.findByRole('button', { name: ReviewCopyDictionary.reject })
    )

    expect(handlers.onReject).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})
