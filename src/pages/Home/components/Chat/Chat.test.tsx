import type { ReactNode } from 'react'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { ReviewCopyDictionary } from '@/features/ActionReview/constants'
import { AgentContext } from '@/providers/AgentProvider'
import type { AgentContextValue } from '@/providers/AgentProvider'
import { ModalProvider } from '@/providers/ModalProvider'
import { useNetwork } from '@/providers/NetworkProvider'
import type {
  ChainChangeListener,
  NetworkContextValue,
} from '@/providers/NetworkProvider'
import { useSession } from '@/providers/SessionProvider'
import type { SessionContextValue } from '@/providers/SessionProvider'
import { QuotaError } from '@/shared/api/queries/chat'
import type { SendChatParams } from '@/shared/api/queries/chat'
import { sendChatMessage } from '@/shared/api/queries/chat/sendChatMessage'
import { getChainAdapter } from '@/shared/chains'
import { verifyTransferPlan } from '@/shared/chains/solana/transferPlan'
import { LockedError } from '@/shared/lib/errors'
import { withKeys } from '@/shared/lib/session/withKeys'
import type { ChatReply, TransferPlan } from '@/shared/types/agent'
import type { ChainId, DerivedKeys } from '@/shared/types/chain'
import type { ChainAdapter, SignRequest } from '@/shared/types/review'
import { createFakeAdapter, fakeKeys, TEST_ADDRESSES } from '@/test-utils/fakes'

import { Chat } from './Chat'
import { ChatCopyDictionary } from './constants'
import {
  createProposalQueue,
  ProposalExpiredError,
} from './lib/createProposalQueue'
import type { ProposalHandlers } from './lib/createProposalQueue'

vi.mock('./hooks/useWalletWelcome', () => ({
  useWalletWelcome: () => ({ phase: 'idle' }),
}))
vi.mock('@/shared/chains', () => ({ getChainAdapter: vi.fn() }))
vi.mock('@/shared/chains/solana/transferPlan', () => ({
  verifyTransferPlan: vi.fn(),
}))
vi.mock('@/shared/lib/session/withKeys', () => ({ withKeys: vi.fn() }))
vi.mock('@/shared/lib/session/assertUnlocked', () => ({
  assertUnlocked: vi.fn(async () => {}),
}))
vi.mock('@/providers/SessionProvider', () => ({ useSession: vi.fn() }))
vi.mock('@/providers/NetworkProvider', () => ({ useNetwork: vi.fn() }))
vi.mock('@/shared/api/queries/chat/sendChatMessage', () => ({
  sendChatMessage: vi.fn(),
}))

const pool = '0x794a61358D6845594F94dc1DB02A252b5b4814aD'
const usdc = '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E'

const agentSource = { type: 'agent', chatSession: '' } as const

const approveRequest: SignRequest = {
  kind: 'evm.transaction',
  source: agentSource,
  transaction: { to: usdc, data: '0x095ea7b3' },
}

const supplyRequest: SignRequest = {
  kind: 'evm.transaction',
  source: agentSource,
  transaction: { to: pool, data: '0x617ba037' },
}

const plan: TransferPlan = {
  id: 'plan-1',
  network: 'mainnet',
  sender: TEST_ADDRESSES.solana,
  recipient: '6Mu7kxw2hJgnHTXp8wnT8Tt6CsqPoFG7Ua2v3XmTy1Q8',
  amount: '1000000',
  decimals: 9,
  mint: null,
  source: null,
  destination: null,
  fee: '5000',
  program: 'native',
  createDestination: false,
  rent: '0',
  message: 'AQ==',
  lastValidBlockHeight: 100,
}

const planRequest: SignRequest = {
  kind: 'solana.transaction',
  source: { type: 'agent', chatSession: 'chat-1' },
  transaction: 'AQ==',
  submit: true,
}

const reply = (overrides: Partial<ChatReply> = {}): ChatReply => ({
  session: 'chat-1',
  answer: 'Done thinking',
  plan: null,
  action: null,
  suggestions: [],
  ui: {
    version: 1,
    id: '00000000-0000-4000-8000-000000000000',
    chain: 'solana',
    account: TEST_ADDRESSES.solana,
    issuedAt: 0,
    blocks: [{ type: 'text', source: 'answer' }],
  },
  ...overrides,
})

const createAgent = (
  overrides: Partial<AgentContextValue> = {}
): AgentContextValue => ({
  ensureLogin: vi.fn(async () => 'token'),
  ensureSession: vi.fn(async () => 'chat-1'),
  reloadLogin: vi.fn(async () => 'token'),
  session: 'chat-1',
  history: [],
  setSession: vi.fn(),
  logout: vi.fn(),
  ...overrides,
})

const setup = (
  options: {
    chain?: ChainId
    agent?: Partial<AgentContextValue>
    adapter?: Partial<ChainAdapter>
  } = {}
) => {
  const { chain = 'solana' } = options
  const listeners = new Set<ChainChangeListener>()
  const network: NetworkContextValue = {
    activeChain: chain,
    setActiveChain: vi.fn(async () => {}),
    onChainChange: vi.fn((listener: ChainChangeListener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }),
  }
  const session: SessionContextValue = {
    status: 'unlocked',
    addresses: TEST_ADDRESSES,
    unlock: vi.fn(async () => {}),
    lock: vi.fn(async () => {}),
    createWallet: vi.fn(async () => {}),
    resetWallet: vi.fn(async () => {}),
  }
  const send = vi.fn(async (_params: SendChatParams): Promise<ChatReply> =>
    reply()
  )
  const adapters = {
    solana: createFakeAdapter('solana', options.adapter),
    avalanche: createFakeAdapter('avalanche', {
      buildAction: async () => [approveRequest, supplyRequest],
      ...options.adapter,
    }),
  }
  const review = {
    solana: vi.spyOn(adapters.solana, 'review'),
    avalanche: vi.spyOn(adapters.avalanche, 'review'),
  }
  const buildAction = vi.spyOn(adapters.avalanche, 'buildAction')
  vi.mocked(getChainAdapter).mockImplementation((id) => adapters[id])
  vi.mocked(useNetwork).mockReturnValue(network)
  vi.mocked(useSession).mockReturnValue(session)
  vi.mocked(sendChatMessage).mockImplementation((_deps, params) => send(params))
  vi.mocked(verifyTransferPlan).mockReturnValue(planRequest)
  const agent = createAgent(options.agent)
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const Wrapper = (props: { children: ReactNode }) => {
    const { children } = props
    return (
      <QueryClientProvider client={client}>
        <AgentContext value={agent}>
          <ModalProvider>{children}</ModalProvider>
        </AgentContext>
      </QueryClientProvider>
    )
  }
  const view = render(<Chat />, { wrapper: Wrapper })
  const switchChain = (next: ChainId) =>
    act(() => listeners.forEach((listener) => listener(next)))
  return { send, review, buildAction, agent, session, switchChain, view }
}

const ask = async (message: string) => {
  await userEvent.type(
    screen.getByPlaceholderText(ChatCopyDictionary.placeholder),
    message
  )
  await userEvent.click(
    screen.getByRole('button', { name: ChatCopyDictionary.send })
  )
}

const signButton = () =>
  screen.findByRole('button', { name: ReviewCopyDictionary.sign })

beforeEach(() => {
  vi.mocked(withKeys).mockImplementation(
    async <T,>(run: (keys: DerivedKeys) => Promise<T>) => run(fakeKeys)
  )
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('Chat', () => {
  it('shows only the newest 3 messages with a persistent composer', async () => {
    const { send } = setup({
      agent: {
        history: [
          ['first question', 'first answer'],
          ['second question', 'second answer'],
        ],
      },
    })
    send.mockImplementation(async () => reply({ answer: 'fresh answer' }))

    expect(screen.getByText('first question')).toBeInTheDocument()

    await ask('third question')
    await ask('fourth question')

    expect(await screen.findByText('fourth question')).toBeInTheDocument()
    expect(screen.queryByText('first question')).not.toBeInTheDocument()
    expect(screen.queryByText('first answer')).not.toBeInTheDocument()
    expect(screen.getByText('second question')).toBeInTheDocument()
    expect(screen.getByText('third question')).toBeInTheDocument()
    expect(
      screen.getByPlaceholderText(ChatCopyDictionary.placeholder)
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'New chat' })
    ).not.toBeInTheDocument()
  })

  it.skip('opens the review sheet with the verified plan request', async () => {
    const { send, review } = setup()
    send.mockResolvedValue(reply({ plan }))

    await ask('send 0.001 SOL to 6Mu7')

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(verifyTransferPlan).toHaveBeenCalledWith(
      plan,
      TEST_ADDRESSES.solana,
      { type: 'agent', chatSession: 'chat-1' }
    )
    await waitFor(() =>
      expect(review.solana).toHaveBeenCalledWith(
        planRequest,
        TEST_ADDRESSES.solana
      )
    )
  })

  it.skip('reviews each built request in order with the chat source', async () => {
    const { send, review } = setup({ chain: 'avalanche' })
    send.mockResolvedValue(reply({ action: 'avalanche' }))

    await ask('aave supply 20 USDC')

    await waitFor(() => expect(review.avalanche).toHaveBeenCalledTimes(1))
    const [first] = review.avalanche.mock.calls[0] ?? []
    expect(first).toEqual({
      ...approveRequest,
      source: { type: 'agent', chatSession: 'chat-1' },
    })
    expect(approveRequest.source).toEqual(agentSource)

    await userEvent.click(await signButton())

    await waitFor(() => expect(review.avalanche).toHaveBeenCalledTimes(2))
    const [second] = review.avalanche.mock.calls[1] ?? []
    expect(second).toEqual({
      ...supplyRequest,
      source: { type: 'agent', chatSession: 'chat-1' },
    })
    expect(
      await screen.findByText(ChatCopyDictionary.confirmed)
    ).toBeInTheDocument()
  })

  it.skip('sends the EVM address with Avalanche messages', async () => {
    const { send } = setup({ chain: 'avalanche' })

    await ask('what is my balance')

    expect(send).toHaveBeenCalledWith({
      message: 'what is my balance',
      chain: 'avalanche',
      evmAddress: TEST_ADDRESSES.avalanche,
    })
  })

  it.skip('sends Solana messages without an EVM address', async () => {
    const { send } = setup()

    await ask('hello')

    expect(send).toHaveBeenCalledWith({
      message: 'hello',
      chain: 'solana',
      evmAddress: undefined,
    })
  })

  it.skip.each([
    ['jupiter swap 1 SOL to USDC', 'jupiter'],
    ['aave supply max USDC', 'avalanche'],
  ] as const)(
    'appends the unsupported notice for %s and builds nothing',
    async (message, action) => {
      const { send, buildAction } = setup({ chain: 'avalanche' })
      send.mockResolvedValue(reply({ action }))

      await ask(message)

      expect(
        await screen.findByText(ChatCopyDictionary.unsupported)
      ).toBeInTheDocument()
      expect(buildAction).not.toHaveBeenCalled()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    }
  )

  it.skip('discards pending proposals and closes the review on a chain change', async () => {
    const { send, review, switchChain } = setup({ chain: 'avalanche' })
    send.mockResolvedValue(reply({ action: 'avalanche' }))

    await ask('aave supply 20 USDC')
    const dialog = await screen.findByRole('dialog')
    expect(
      await within(dialog).findByRole('button', {
        name: ReviewCopyDictionary.sign,
      })
    ).toBeEnabled()

    switchChain('solana')

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )
    await new Promise((done) => setTimeout(done, 300))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(review.avalanche).toHaveBeenCalledTimes(1)
  })

  it('keeps the draft when the other extension view owns the chat lock', async () => {
    const { send } = setup()
    const lock = vi
      .spyOn(navigator.locks, 'request')
      .mockImplementationOnce(async (_name, options, run) => {
        if (typeof options !== 'function') await run?.(null)
      })
    try {
      await ask('second view')
      await screen.findByText('A reply is in progress in another window.')
      expect(
        screen.getByPlaceholderText(ChatCopyDictionary.placeholder)
      ).toHaveValue('second view')
      expect(send).not.toHaveBeenCalled()
    } finally {
      lock.mockRestore()
    }
  })

  it('prevents stale approvals and late proposal builders after discard', async () => {
    const present =
      vi.fn<(_request: SignRequest, handlers: ProposalHandlers) => void>()
    const close = vi.fn()
    const queue = createProposalQueue({ present, close, notify: vi.fn() })
    const generation = queue.begin()
    queue.enqueue([approveRequest, supplyRequest], generation)
    const approval = present.mock.calls[0]![1]
    await approval.beforeSign()
    queue.discard()
    await expect(approval.beforeSign()).rejects.toBeInstanceOf(
      ProposalExpiredError
    )
    queue.enqueue([supplyRequest], generation)
    expect(close).toHaveBeenCalledTimes(1)
    expect(present).toHaveBeenCalledTimes(1)
  })

  it('admits only one submit in the same tick and preserves the next draft', async () => {
    const { send } = setup()
    const pending = Promise.withResolvers<ChatReply>()
    send.mockReturnValue(pending.promise)
    const input = screen.getByPlaceholderText(ChatCopyDictionary.placeholder)
    await userEvent.type(input, 'first')
    const form = input.closest('form')!
    await act(async () => {
      fireEvent.submit(form)
      fireEvent.submit(form)
    })
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1))
    await userEvent.type(input, 'next')
    await act(async () => {
      fireEvent.submit(form)
    })
    expect(input).toHaveValue('next')
    expect(send).toHaveBeenCalledTimes(1)
    await act(async () => pending.resolve(reply()))
    await screen.findByText('Done thinking')
    await userEvent.click(
      screen.getByRole('button', { name: ChatCopyDictionary.send })
    )
    await waitFor(() => expect(send).toHaveBeenCalledTimes(2))
  })

  it.each(['chain', 'account', 'restart', 'unmount'])(
    'aborts streamed turns on %s',
    async (mode) => {
      const { send, switchChain, session, agent, view, review } = setup()
      send.mockResolvedValue(
        reply({ answer: 'old answer ' + 'extra words '.repeat(60), plan })
      )
      await ask('old request')
      await screen.findByText(/old answer/)
      const signal = send.mock.calls[0]?.[0].signal
      if (mode === 'chain') switchChain('avalanche')
      else if (mode === 'unmount') view.unmount()
      else {
        if (mode === 'account')
          session.addresses = { ...TEST_ADDRESSES, solana: 'new-account' }
        else agent.session = 'chat-2'
        view.rerender(<Chat />)
      }
      expect(signal?.aborted).toBe(true)
      expect(screen.queryByText(/old answer/)).not.toBeInTheDocument()
      expect(verifyTransferPlan).not.toHaveBeenCalled()
      expect(review.solana).not.toHaveBeenCalled()
    }
  )

  it('drops proposals that arrive after a chain change', async () => {
    let answer: (value: ChatReply) => void = () => {}
    const { send, switchChain } = setup({ chain: 'avalanche' })
    send.mockImplementation(
      () =>
        new Promise<ChatReply>((resolve) => {
          answer = resolve
        })
    )

    await ask('aave supply 20 USDC')
    switchChain('solana')
    await act(async () => answer(reply({ action: 'avalanche' })))

    await new Promise((done) => setTimeout(done, 50))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows the quota message from the API', async () => {
    const { send } = setup()
    send.mockRejectedValue(new QuotaError())

    await ask('hello')

    expect(
      await screen.findByText('Chat limit reached. Try again later.')
    ).toBeInTheDocument()
  })

  it('shows Unlock when the login finds the wallet locked', async () => {
    const ensureLogin = vi
      .fn<AgentContextValue['ensureLogin']>()
      .mockRejectedValueOnce(new LockedError())
      .mockResolvedValue('token')
    const { session } = setup({ agent: { ensureLogin } })

    const password = await screen.findByLabelText('Password')
    await userEvent.type(password, 'password-1')
    await userEvent.click(screen.getByRole('button', { name: 'Unlock' }))

    expect(session.unlock).toHaveBeenCalledWith('password-1')
    await waitFor(() => expect(ensureLogin).toHaveBeenCalledTimes(2))
    await waitFor(() =>
      expect(screen.queryByLabelText('Password')).not.toBeInTheDocument()
    )
  })

  it.skip('keeps the review sheet locked out of execute while the wallet is locked', async () => {
    const { send, review } = setup()
    send.mockResolvedValue(reply({ plan }))
    vi.mocked(withKeys).mockRejectedValue(new LockedError())

    await ask('send 0.001 SOL')
    await waitFor(() => expect(review.solana).toHaveBeenCalled())
    await userEvent.click(await signButton())

    expect(await screen.findByLabelText('Password')).toBeInTheDocument()
    expect(screen.queryByText(ChatCopyDictionary.confirmed)).toBeNull()
  })

  it('shows the typing indicator while waiting and streams the whole answer', async () => {
    let answer: (value: ChatReply) => void = () => {}
    const { send } = setup()
    send.mockImplementation(
      () =>
        new Promise<ChatReply>((resolve) => {
          answer = resolve
        })
    )

    await ask('what is my balance')

    expect(
      screen.getByRole('status', { name: ChatCopyDictionary.typing })
    ).toBeInTheDocument()
    const text =
      'You hold 1.5 SOL and 20 USDC on Solana.\nNothing is staked right now.'
    await act(async () => answer(reply({ answer: text })))

    await waitFor(() =>
      expect(screen.getByText(/You hold 1.5 SOL/).textContent).toBe(text)
    )
    expect(
      screen.queryByRole('status', { name: ChatCopyDictionary.typing })
    ).not.toBeInTheDocument()
  })

  it.skip('shows a proposal card whose status follows the review to Signed', async () => {
    const { send, review } = setup({ chain: 'avalanche' })
    send.mockResolvedValue(reply({ action: 'avalanche' }))

    await ask('aave supply 20 USDC')

    const card = await screen.findByRole('article', { name: 'Supply to Aave' })
    expect(within(card).getByText('20 USDC')).toBeInTheDocument()
    expect(within(card).getByText('Awaiting signature')).toBeInTheDocument()

    await userEvent.click(await signButton())
    await waitFor(() => expect(review.avalanche).toHaveBeenCalledTimes(2))
    expect(within(card).getByText('Awaiting signature')).toBeInTheDocument()

    await userEvent.click(await signButton())
    await waitFor(() =>
      expect(within(card).getByText('Signed')).toBeInTheDocument()
    )
    expect(screen.getAllByText(ChatCopyDictionary.confirmed)).toHaveLength(2)
  })

  it.skip('marks the proposal card Rejected when the review is rejected', async () => {
    const { send } = setup()
    send.mockResolvedValue(reply({ plan }))

    await ask('send 0.001 SOL to 6Mu7')

    const card = await screen.findByRole('article', { name: 'Transfer' })
    expect(within(card).getByText('0.001 SOL')).toBeInTheDocument()
    expect(within(card).getByText('6Mu7…y1Q8')).toBeInTheDocument()
    await userEvent.click(
      await screen.findByRole('button', { name: ReviewCopyDictionary.reject })
    )

    await waitFor(() =>
      expect(within(card).getByText('Rejected')).toBeInTheDocument()
    )
    expect(
      await screen.findByText(ChatCopyDictionary.rejected)
    ).toBeInTheDocument()
  })

  it.skip('marks the proposal card Cancelled when a chain change discards it', async () => {
    const { send, switchChain } = setup({ chain: 'avalanche' })
    send.mockResolvedValue(reply({ action: 'avalanche' }))

    await ask('aave supply 20 USDC')
    const card = await screen.findByRole('article', { name: 'Supply to Aave' })
    await screen.findByRole('dialog')

    switchChain('solana')

    await waitFor(() =>
      expect(within(card).getByText('Cancelled')).toBeInTheDocument()
    )
  })
})
