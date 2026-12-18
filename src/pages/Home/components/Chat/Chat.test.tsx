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

import {
  ReviewCopyDictionary,
  WarningDictionary,
} from '@/features/ActionReview/constants'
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
import { AgentApiError } from '@/shared/api/instances/agent'
import { ApiRoutes } from '@/shared/api/routes'
import { getChainAdapter } from '@/shared/chains'
import { verifyTransferPlan } from '@/shared/chains/solana/transferPlan'
import { LockedError } from '@/shared/lib/errors'
import { withKeys } from '@/shared/lib/session/withKeys'
import { walletUiReplySchema } from '@/shared/lib/walletUi'
import aave from '@/shared/lib/walletUi/fixtures/avalanche-aave.json'
import transfer from '@/shared/lib/walletUi/fixtures/solana-send.json'
import type { ChatReply, ChatFamily } from '@/shared/types/agent'
import type { ChainId, DerivedKeys } from '@/shared/types/chain'
import type { ChainAdapter, SignRequest } from '@/shared/types/review'
import { createFakeAdapter, fakeKeys, fakeReview } from '@/test-utils/fakes'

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
vi.mock('@/shared/chains/solana/transferPlan', { spy: true })
vi.mock('@/shared/lib/session/withKeys', () => ({ withKeys: vi.fn() }))
vi.mock('@/shared/lib/session/assertUnlocked', () => ({
  assertUnlocked: vi.fn(async () => {}),
}))
vi.mock('@/providers/SessionProvider', () => ({ useSession: vi.fn() }))
vi.mock('@/providers/NetworkProvider', () => ({ useNetwork: vi.fn() }))
// Only the HTTP boundary is stubbed. Replies still go through the wallet UI
// schema, context validation, local intent parsing and real plan verification.
const post = vi.hoisted(() => vi.fn())
vi.mock('@/shared/api/instances/agent', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  agentApi: { post },
}))

const chatId = transfer.session
const addresses = {
  solana: transfer.ui.account,
  avalanche: aave.ui.account as `0x${string}`,
}
const transferReply = () =>
  walletUiReplySchema.parse({ ...transfer, answer: 'Transfer prepared' })
const aaveReply = () =>
  walletUiReplySchema.parse({ ...aave, answer: 'Supply prepared' })
const transferMessage = 'send 0.1 SOL to ' + transfer.plan.recipient
const supplyMessage = 'aave supply 1 USDC'
const localMessage = 'uniswap lp 0.1 WAVAX 2 USDC'
const localRequest = (): SignRequest => ({
  kind: 'evm.transaction',
  source: { type: 'agent', chatSession: '' },
  transaction: { to: addresses.avalanche, data: '0x1234' },
})

const reply = (overrides: Partial<ChatReply> = {}): ChatReply => ({
  session: chatId,
  answer: 'Done thinking',
  plan: null,
  action: null,
  suggestions: [],
  ui: {
    version: 1,
    id: '00000000-0000-4000-8000-000000000000',
    chain: 'solana',
    account: addresses.solana,
    issuedAt: 0,
    blocks: [{ type: 'text', source: 'answer' }],
  },
  ...overrides,
})

const builderReply = (
  family: ChatFamily = 'avalanche',
  operation = 'lp',
  chain: ChainId = family === 'avalanche' ? 'avalanche' : 'solana'
) =>
  reply({
    action: family,
    ui: {
      ...reply().ui,
      chain,
      account: addresses[chain],
      blocks: [
        { type: 'text', source: 'answer' },
        { type: 'builder', family, operation, control: 'open' },
      ],
    },
  })

const createAgent = (
  overrides: Partial<AgentContextValue> = {}
): AgentContextValue => ({
  ensureLogin: vi.fn(async () => 'token'),
  ensureSession: vi.fn(async () => chatId),
  reloadLogin: vi.fn(async () => 'token'),
  session: chatId,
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
    addresses: addresses,
    unlock: vi.fn(async () => {}),
    lock: vi.fn(async () => {}),
    createWallet: vi.fn(async () => {}),
    resetWallet: vi.fn(async () => {}),
  }
  const send = vi.fn(
    async (_body: unknown, _signal?: AbortSignal): Promise<ChatReply> =>
      reply({ ui: { ...reply().ui, chain, account: addresses[chain] } })
  )
  post.mockImplementation(
    async (_url: string, body: unknown, options: { signal?: AbortSignal }) => ({
      data: await send(body, options.signal),
    })
  )
  const adapters = {
    solana: createFakeAdapter('solana', options.adapter),
    avalanche: createFakeAdapter('avalanche', {
      buildAction: async () => [localRequest()],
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
  const execute = vi.spyOn(adapters[chain], 'execute')
  const buildSolana = vi.spyOn(adapters.solana, 'buildAction')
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
  return {
    send,
    review,
    buildAction,
    buildSolana,
    execute,
    agent,
    session,
    switchChain,
    view,
  }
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

const signButton = async () => {
  const button = await screen.findByRole('button', {
    name: ReviewCopyDictionary.sign,
  })
  await waitFor(() => expect(button).toBeEnabled())
  return button
}

const reviewButton = () => screen.findByRole('button', { name: 'Review' })
const buildButton = () =>
  screen.findByRole('button', { name: 'Review transaction' })

beforeEach(() => {
  // jsdom and the external web3.js decoder use different typed-array realms.
  // Match Node Buffer's realm when decoding the unsigned transaction fixture.
  vi.stubGlobal('Uint8Array', Object.getPrototypeOf(Buffer))
  vi.mocked(withKeys).mockImplementation(
    async <T,>(run: (keys: DerivedKeys) => Promise<T>) => run(fakeKeys)
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('Chat', () => {
  it('keeps restored turns visible after the third question with a persistent composer', async () => {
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
    expect(screen.getByText('first question')).toBeInTheDocument()
    expect(screen.getByText('first answer')).toBeInTheDocument()
    expect(screen.getByText('second question')).toBeInTheDocument()
    expect(screen.getByText('third question')).toBeInTheDocument()
    expect(
      screen.getByPlaceholderText(ChatCopyDictionary.placeholder)
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'New chat' })
    ).not.toBeInTheDocument()
  })

  it('requires an explicit review of a verified typed transfer before signing', async () => {
    const { send, review, execute } = setup()
    send.mockResolvedValue(transferReply())
    await ask(transferMessage)
    await waitFor(() => expect(verifyTransferPlan).toHaveBeenCalledTimes(1))
    const result = vi.mocked(verifyTransferPlan).mock.results[0]
    if (result?.type === 'throw') throw result.value
    const button = await reviewButton()
    expect(verifyTransferPlan).toHaveBeenCalledWith(
      transfer.plan,
      addresses.solana,
      { type: 'agent', chatSession: chatId }
    )
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(review.solana).not.toHaveBeenCalled()
    await userEvent.click(button)
    await signButton()
    expect(review.solana).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'solana.transaction',
        source: { type: 'agent', chatSession: chatId },
        submit: true,
      }),
      addresses.solana
    )
    expect(execute).not.toHaveBeenCalled()
  })

  it('checks all Aave approval calldata before presenting each confirmed step in order', async () => {
    const { send, review, execute, buildAction } = setup({ chain: 'avalanche' })
    send.mockResolvedValue(aaveReply())
    await ask(supplyMessage)
    const card = await screen.findByRole('article', { name: 'Supply to Aave' })
    expect(within(card).getByText('1 USDC')).toBeInTheDocument()
    expect(within(card).getByText('Ready to review')).toBeInTheDocument()
    await userEvent.click(await reviewButton())
    const steps = [aave.plan.approvalReset, aave.plan.approval, aave.plan]
    for (const [index, step] of steps.entries()) {
      await waitFor(() =>
        expect(review.avalanche).toHaveBeenCalledTimes(index + 1)
      )
      const [request, address] = review.avalanche.mock.calls[index]!
      expect(address).toBe(addresses.avalanche)
      expect(request).toMatchObject({
        source: { type: 'agent', chatSession: chatId },
        kind: 'evm.transaction',
        transaction: { data: step.data, value: step.value },
      })
      expect(execute).toHaveBeenCalledTimes(index)
      await userEvent.click(await signButton())
    }
    await waitFor(() =>
      expect(within(card).getByText('Signed')).toBeInTheDocument()
    )
    expect(execute).toHaveBeenCalledTimes(3)
    expect(buildAction).not.toHaveBeenCalled()
  })

  it.each(['avalanche', 'solana'] as const)(
    'posts only the correct %s wallet context',
    async (chain) => {
      setup({ chain })
      await ask('hello')
      await screen.findByText('Done thinking')
      const body = {
        message: 'hello',
        session: chatId,
        chain,
        uiVersion: 1,
        ...(chain === 'avalanche'
          ? { evm_address: addresses.avalanche, avalancheActions: 1 }
          : {}),
      }
      expect(post).toHaveBeenCalledExactlyOnceWith(ApiRoutes.chat, body, {
        signal: expect.any(AbortSignal),
      })
      expect(post.mock.calls[0]?.[1]).toStrictEqual(body)
    }
  )

  it.each(['chain', 'session', 'account'])(
    'discards a typed answer for another %s before it reaches the UI',
    async (wrong) => {
      const { send, buildAction, execute } = setup({ chain: 'avalanche' })
      const response = builderReply()
      if (wrong === 'chain') {
        response.ui.chain = 'solana'
        response.ui.account = addresses.solana
      } else if (wrong === 'session') response.session = response.ui.id
      else response.ui.account = '0x2222222222222222222222222222222222222222'
      send.mockResolvedValue(response)
      await ask(localMessage)
      await screen.findByText(ChatCopyDictionary.unverifiedReply)
      expect(screen.queryByText(response.answer)).toBeNull()
      expect(screen.queryByRole('article')).toBeNull()
      expect(buildAction).not.toHaveBeenCalled()
      expect(execute).not.toHaveBeenCalled()
    }
  )

  it.each([
    ['jupiter swap 1 SOL to USDC', 'jupiter', 'swap', 'avalanche'],
    ['kamino supply 2 USDC', 'kamino', 'borrow', 'solana'],
    ['jupiter swap max 1 SOL to USDC', 'jupiter', 'swap', 'solana'],
    ['coffer swap 1 SOL to USDC', 'jupiter', 'swap', 'solana'],
  ] as const)(
    'does not turn a mismatched or incomplete request into an action for %s',
    async (message, family, operation, chain) => {
      const { send, buildAction, buildSolana } = setup({ chain })
      send.mockResolvedValue(builderReply(family, operation, chain))
      await ask(message)
      await screen.findByText('Done thinking')
      expect(screen.queryByRole('article')).toBeNull()
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(buildAction).not.toHaveBeenCalled()
      expect(buildSolana).not.toHaveBeenCalled()
    }
  )

  it('requires manual input when a max swap has no verified balance', async () => {
    const { send, buildSolana, execute } = setup()
    send.mockResolvedValue(builderReply('jupiter', 'swap'))
    buildSolana.mockResolvedValue([])
    await ask('jupiter swap max SOL to USDC')
    const field = await screen.findByRole('textbox', {
      name: 'Jupiter amount in SOL',
    })
    const button = await buildButton()
    expect(button).toBeDisabled()
    expect(buildSolana).not.toHaveBeenCalled()
    await userEvent.type(field, '0,123')
    await userEvent.click(button)
    expect(buildSolana).toHaveBeenCalledExactlyOnceWith(
      {
        family: 'jupiter',
        op: 'swap',
        amount: '0.123',
        tokenIn: 'SOL',
        tokenOut: 'USDC',
        slippageBps: 50,
      },
      addresses.solana
    )
    expect(execute).not.toHaveBeenCalled()
  })

  it('checks one exact swap locally without another chat request or an automatic signature', async () => {
    const { send, buildSolana, execute } = setup()
    const response = reply()
    response.ui.blocks.push({
      type: 'quotes',
      input: 'SOL',
      output: 'USDC',
      amount: '0.1',
      slippageBps: 50,
      routes: [],
    })
    send.mockResolvedValue(response)
    buildSolana.mockResolvedValue([])
    await ask('swap 0.1 SOL to USDC')
    const button = await screen.findByRole('button', { name: 'Recheck Coffer' })
    expect(buildSolana).not.toHaveBeenCalled()
    await userEvent.click(button)
    expect(buildSolana).toHaveBeenCalledExactlyOnceWith(
      {
        family: 'coffer',
        op: 'swap',
        amount: '0.1',
        tokenIn: 'SOL',
        tokenOut: 'USDC',
        slippageBps: 50,
      },
      addresses.solana
    )
    expect(send).toHaveBeenCalledTimes(1)
    expect(execute).not.toHaveBeenCalled()
  })

  it('does not advance an Aave approval chain if the network changes', async () => {
    const { send, review, switchChain, execute } = setup({ chain: 'avalanche' })
    send.mockResolvedValue(aaveReply())
    await ask(supplyMessage)
    await userEvent.click(await reviewButton())
    await signButton()
    switchChain('solana')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByText('Cancelled')).toBeInTheDocument()
    expect(review.avalanche).toHaveBeenCalledTimes(1)
    expect(execute).not.toHaveBeenCalled()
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

  it('keeps an active review and reports partial execution if the second step expires', async () => {
    const present =
      vi.fn<(_request: SignRequest, handlers: ProposalHandlers) => void>()
    const first = vi.fn()
    const other = vi.fn()
    const queue = createProposalQueue({
      present,
      close: vi.fn(),
      notify: vi.fn(),
    })
    let now = 1
    queue.enqueue([localRequest(), localRequest()], queue.begin(), {
      onStatus: first,
      now: () => now,
      expiresAtMs: 3,
    })
    queue.enqueue([localRequest()], queue.begin(), { onStatus: other })
    expect(other).toHaveBeenCalledWith('cancelled')
    expect(present).toHaveBeenCalledTimes(1)
    const handlers = present.mock.calls[0]![1]
    handlers.onComplete({
      result: { kind: 'signature', signature: 'mock' },
      confirmation: 'confirmed',
    })
    expect(present).toHaveBeenCalledTimes(2)
    await expect(handlers.beforeSign()).rejects.toBeInstanceOf(
      ProposalExpiredError
    )
    now = 4
    await expect(present.mock.calls[1]![1].beforeSign()).rejects.toBeInstanceOf(
      ProposalExpiredError
    )
    expect(first).toHaveBeenCalledWith('partial')
    expect(queue.busy()).toBe(false)
  })

  it('prevents stale approvals and late proposal builders after discard', async () => {
    const present =
      vi.fn<(_request: SignRequest, handlers: ProposalHandlers) => void>()
    const close = vi.fn()
    const queue = createProposalQueue({ present, close, notify: vi.fn() })
    const generation = queue.begin()
    queue.enqueue([localRequest(), localRequest()], generation)
    const approval = present.mock.calls[0]![1]
    await approval.beforeSign()
    queue.discard()
    await expect(approval.beforeSign()).rejects.toBeInstanceOf(
      ProposalExpiredError
    )
    queue.enqueue([localRequest()], generation)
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
      send.mockResolvedValue({
        ...transferReply(),
        answer: 'old answer ' + 'extra words '.repeat(60),
      })
      await ask(transferMessage)
      await screen.findByText(/old answer/)
      const signal = send.mock.calls[0]?.[1]
      await act(async () => {
        if (mode === 'chain') switchChain('avalanche')
        else if (mode === 'unmount') view.unmount()
        else {
          if (mode === 'account')
            session.addresses = { ...addresses, solana: 'new-account' }
          else agent.session = 'chat-2'
          view.rerender(<Chat />)
        }
      })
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

    await ask(supplyMessage)
    switchChain('solana')
    await act(async () => answer(aaveReply()))

    expect(screen.queryByRole('article')).toBeNull()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows the quota message from the API', async () => {
    const { send } = setup()
    send.mockRejectedValue(new AgentApiError(429))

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

  it('keeps the review sheet locked out of execute while the wallet is locked', async () => {
    const { send, review, execute } = setup()
    send.mockResolvedValue(transferReply())
    vi.mocked(withKeys).mockRejectedValue(new LockedError())

    await ask(transferMessage)
    await userEvent.click(await reviewButton())
    await waitFor(() => expect(review.solana).toHaveBeenCalled())
    await userEvent.click(await signButton())

    expect(await screen.findByLabelText('Password')).toBeInTheDocument()
    expect(screen.queryByText(ChatCopyDictionary.confirmed)).toBeNull()
    expect(execute).not.toHaveBeenCalled()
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

  it('marks a rejected transfer terminal and never executes it', async () => {
    const { send, execute } = setup()
    send.mockResolvedValue(transferReply())
    await ask(transferMessage)
    const card = await screen.findByRole('article', { name: 'Transfer' })
    expect(within(card).getByText('0.1 SOL')).toBeInTheDocument()
    await userEvent.click(await reviewButton())
    await userEvent.click(
      await screen.findByRole('button', { name: ReviewCopyDictionary.reject })
    )
    await within(card).findByText('Rejected')
    expect(within(card).queryByRole('button')).toBeNull()
    expect(execute).not.toHaveBeenCalled()
  })

  it.each(['amount', 'recipient', 'message'])(
    'blocks a transfer if its %s differs from the original message',
    async (field) => {
      const { send, review, execute } = setup()
      const result = transferReply()
      result.plan = {
        ...transfer.plan,
        network: 'mainnet',
        program: 'native',
        [field]:
          field === 'amount'
            ? '1000000'
            : field === 'recipient'
              ? addresses.solana
              : 'AQ==',
      }
      send.mockResolvedValue(result)
      await ask(transferMessage)
      await screen.findByText('Not verified')
      expect(screen.queryByRole('button', { name: 'Review' })).toBeNull()
      expect(review.solana).not.toHaveBeenCalled()
      expect(execute).not.toHaveBeenCalled()
    }
  )

  it('builds once, preserves request identity, and requires a separate click to sign', async () => {
    const { send, buildAction, review, execute } = setup({ chain: 'avalanche' })
    const pending = Promise.withResolvers<SignRequest[]>()
    buildAction.mockReturnValue(pending.promise)
    send.mockResolvedValue(builderReply())
    await ask(localMessage)
    const button = await buildButton()
    expect(buildAction).not.toHaveBeenCalled()
    await act(async () => {
      fireEvent.click(button)
      fireEvent.click(button)
    })
    expect(buildAction).toHaveBeenCalledExactlyOnceWith(
      { family: 'avalanche', op: 'lp', wavax: '0.1', usdc: '2' },
      addresses.avalanche
    )
    await screen.findByText('Preparing…')
    const request = localRequest()
    await act(async () => pending.resolve([request]))
    const sign = await signButton()
    expect(review.avalanche.mock.calls[0]?.[0]).toBe(request)
    expect(request.source).toEqual({ type: 'agent', chatSession: chatId })
    expect(Object.isFrozen(request)).toBe(true)
    expect(execute).not.toHaveBeenCalled()
    expect(
      within(screen.getByRole('dialog')).getByText('0.1 WAVAX + 2 USDC')
    ).toBeInTheDocument()
    await userEvent.click(sign)
    await screen.findByText('Signed')
    expect(execute).toHaveBeenCalledTimes(1)
    expect(execute.mock.calls[0]?.[0]).toBe(request)
    expect(
      screen.queryByRole('button', { name: 'Review transaction' })
    ).toBeNull()
  })

  it.each(['account', 'restart', 'chain'])(
    'suppresses an in-flight local build after %s change',
    async (mode) => {
      const { send, buildAction, session, agent, view, switchChain, review } =
        setup({ chain: 'avalanche' })
      const pending = Promise.withResolvers<SignRequest[]>()
      buildAction.mockReturnValue(pending.promise)
      send.mockResolvedValue(builderReply())
      await ask(localMessage)
      await userEvent.click(await buildButton())
      await screen.findByText('Preparing…')
      if (mode === 'chain') switchChain('solana')
      else {
        if (mode === 'restart') agent.session = 'other-chat'
        else session.addresses = { ...addresses, solana: 'other-account' }
        view.rerender(<Chat />)
      }
      await act(async () => pending.resolve([localRequest()]))
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(review.avalanche).not.toHaveBeenCalled()
    }
  )

  it('cancels a signature if the user switches accounts while keys are loading', async () => {
    const { send, session, view, execute } = setup()
    const unlock = Promise.withResolvers<void>()
    vi.mocked(withKeys).mockImplementationOnce(
      async <T,>(run: (keys: DerivedKeys) => Promise<T>) => {
        await unlock.promise
        return run(fakeKeys)
      }
    )
    send.mockResolvedValue(transferReply())
    await ask(transferMessage)
    await userEvent.click(await reviewButton())
    await userEvent.click(await signButton())
    await waitFor(() => expect(withKeys).toHaveBeenCalledTimes(1))
    session.addresses = { ...addresses, solana: transfer.plan.recipient }
    view.rerender(<Chat />)
    await act(async () => unlock.resolve())
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(execute).not.toHaveBeenCalled()
  })

  it('requires local Jupiter quote metadata before presenting a transaction for signature', async () => {
    const { send, buildSolana, review, execute } = setup()
    buildSolana.mockResolvedValueOnce([
      {
        kind: 'solana.transaction',
        source: { type: 'agent', chatSession: '' },
        transaction: 'AQ==',
        submit: true,
      },
    ])
    send.mockResolvedValue(builderReply('jupiter', 'swap'))
    await ask('свапни 0,1 SOL на USDC через юпитер')
    await userEvent.click(await buildButton())
    expect(buildSolana).toHaveBeenCalledExactlyOnceWith(
      {
        family: 'jupiter',
        op: 'swap',
        amount: '0.1',
        tokenIn: 'SOL',
        tokenOut: 'USDC',
        slippageBps: 50,
      },
      addresses.solana
    )
    await screen.findByText(/Missing local swap quote/)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(review.solana).not.toHaveBeenCalled()
    expect(execute).not.toHaveBeenCalled()
  })

  it('rejects altered approval bytes even if the Aave summary matches', async () => {
    const { send, review, execute } = setup({ chain: 'avalanche' })
    const response = aaveReply()
    const plan = response.plan
    if (
      !plan ||
      !('kind' in plan) ||
      plan.kind !== 'avalanche-aave' ||
      !plan.approval
    )
      throw new Error('Missing fixture')
    plan.approval.data = plan.approval.data.slice(0, -1) + '1'
    send.mockResolvedValue(response)
    await ask(supplyMessage)
    await screen.findByText('Not verified')
    expect(screen.queryByRole('button', { name: 'Review' })).toBeNull()
    expect(review.avalanche).not.toHaveBeenCalled()
    expect(execute).not.toHaveBeenCalled()
  })

  it('restores a failed builder for retry and refuses to sign a warned local transaction', async () => {
    const { send, buildAction, execute } = setup({
      chain: 'avalanche',
      adapter: {
        review: async (request) => ({
          ...fakeReview(request, 'avalanche'),
          warnings: ['unknownContract'],
        }),
      },
    })
    send.mockResolvedValue(builderReply())
    buildAction.mockRejectedValueOnce(new Error('No current quote'))
    await ask(localMessage)
    await userEvent.click(await buildButton())
    await screen.findByText(/No current quote/)
    await userEvent.click(await buildButton())
    await screen.findByText(WarningDictionary.unknownContract)
    const sign = await screen.findByRole('button', {
      name: ReviewCopyDictionary.sign,
    })
    expect(sign).toBeDisabled()
    await userEvent.click(sign)
    expect(execute).not.toHaveBeenCalled()
    await userEvent.click(
      screen.getByRole('button', { name: ReviewCopyDictionary.reject })
    )
    await screen.findByText('Rejected')
    expect(buildAction).toHaveBeenCalledTimes(2)
  })
})
