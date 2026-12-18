import type { UIMessageChunk } from 'ai'

import { AgentApiError } from '@/shared/api/instances/agent'
import {
  ChatConflictError,
  ChatErrorDictionary,
  createChatMessage,
  createReset,
  MessageTooLongError,
  QuotaError,
} from '@/shared/api/queries/chat'
import type * as ChatQueries from '@/shared/api/queries/chat'
import { sendChatMessage } from '@/shared/api/queries/chat/sendChatMessage'
import { LockedError } from '@/shared/lib/errors'
import type { ChatReply, TransferPlan } from '@/shared/types/agent'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import type { AgentMessage } from '../components/MessagePart'
import { ChatCopyDictionary } from '../constants'

import { createAgentTransport, splitIntoChunks } from './createAgentTransport'
import type { AgentDataPart, AgentTurn } from './createAgentTransport'

vi.mock('@/shared/api/queries/chat', async (importOriginal) => ({
  ...(await importOriginal<typeof ChatQueries>()),
  createChatMessage: vi.fn(),
  createReset: vi.fn(),
}))

const plan: TransferPlan = {
  id: 'plan-1',
  network: 'mainnet',
  sender: TEST_ADDRESSES.solana,
  recipient: '6Mu7kxw2hJgnHTXp8wnT8Tt6CsqPoFG7Ua2v3XmTy1Q8',
  amount: '100000000',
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

const reply = (overrides: Partial<ChatReply> = {}): ChatReply => ({
  session: 'session-1',
  answer: 'Your balance is 1 SOL and 20 USDC today.',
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

const userMessage = (text: string): AgentMessage => ({
  id: 'user-1',
  role: 'user',
  parts: [{ type: 'text', text }],
})

const setup = (
  options: { reducedMotion?: boolean; extras?: AgentTurn['extras'] } = {}
) => {
  const { reducedMotion = false, extras = () => [] } = options
  const agent = {
    ensureSession: vi.fn(async () => 'session-1'),
    reloadLogin: vi.fn(async () => 'refreshed'),
    setSession: vi.fn(),
  }
  const transport = createAgentTransport({
    send: (params) => sendChatMessage(agent, params),
    reducedMotion: () => reducedMotion,
    delayMs: 5,
  })
  const turn: AgentTurn = {
    chain: 'solana',
    account: TEST_ADDRESSES.solana,
    isCurrent: () => true,
    extras: vi.fn(extras),
  }
  const run = async (text: string) => {
    const stream = await transport.sendMessages({
      trigger: 'submit-message',
      chatId: 'chat',
      messageId: undefined,
      messages: [userMessage(text)],
      abortSignal: undefined,
      metadata: turn,
    })
    const chunks: UIMessageChunk[] = []
    const reader = stream.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return chunks
      chunks.push(value)
    }
  }
  return { agent, turn, run }
}

const deltas = (chunks: UIMessageChunk[]) =>
  chunks.flatMap((chunk) => (chunk.type === 'text-delta' ? [chunk.delta] : []))

const notices = (chunks: UIMessageChunk[]) =>
  chunks.flatMap((chunk) =>
    chunk.type === 'data-notice' ? [(chunk.data as { text: string }).text] : []
  )

afterEach(() => {
  vi.clearAllMocks()
})

describe('splitIntoChunks', () => {
  it('splits into word pairs that join back into the text', () => {
    const text = '  one two\nthree  four five '
    const chunks = splitIntoChunks(text)
    expect(chunks.join('')).toBe(text)
    expect(chunks).toEqual(['  one two\n', 'three  four ', 'five '])
  })
})

describe('createAgentTransport', () => {
  it('retries one short cooldown only in the same wallet', async () => {
    vi.mocked(createChatMessage)
      .mockRejectedValueOnce(new QuotaError(undefined, 2))
      .mockResolvedValueOnce(reply())
    const { turn, run } = setup({ reducedMotion: true })
    turn.canRetry = () => true
    expect(deltas(await run('Balance'))).toEqual([reply().answer])
    expect(createChatMessage).toHaveBeenCalledTimes(2)
  })

  it('cancels retries across session changes and reports longer waits', async () => {
    vi.mocked(createChatMessage)
      .mockRejectedValueOnce(new QuotaError(undefined, 2))
      .mockRejectedValueOnce(new QuotaError(undefined, 2100))
    const { turn, run } = setup()
    turn.canRetry = vi.fn().mockReturnValueOnce(true).mockReturnValue(false)
    expect(notices(await run('Balance'))).toEqual([
      ChatErrorDictionary.conflict,
    ])
    expect(notices(await run('Balance'))).toEqual([
      'Chat limit reached. Try again in 3s.',
    ])
    expect(createChatMessage).toHaveBeenCalledTimes(2)
  })

  it('does not retry the same cooldown twice', async () => {
    vi.mocked(createChatMessage).mockRejectedValue(new QuotaError(undefined, 2))
    const { turn, run } = setup()
    turn.canRetry = () => true
    expect(notices(await run('Balance'))).toEqual([
      'Chat limit reached. Try again in 1s.',
    ])
    expect(createChatMessage).toHaveBeenCalledTimes(2)
  })

  it('streams the answer as ordered word chunks after the request', async () => {
    vi.mocked(createChatMessage).mockResolvedValue(reply())
    const { run } = setup()

    const chunks = await run('what is my balance')

    expect(createChatMessage).toHaveBeenCalledWith({
      session: 'session-1',
      account: TEST_ADDRESSES.solana,
      signal: undefined,
      message: 'what is my balance',
      chain: 'solana',
      evm_address: undefined,
    })
    const types = chunks.map((chunk) => chunk.type)
    expect(types[0]).toBe('start')
    expect(types.at(-1)).toBe('finish')
    expect(types.indexOf('text-start')).toBeLessThan(
      types.indexOf('text-delta')
    )
    expect(types.lastIndexOf('text-delta')).toBeLessThan(
      types.indexOf('text-end')
    )
    expect(deltas(chunks)).toEqual([
      'Your balance ',
      'is 1 ',
      'SOL and ',
      '20 USDC ',
      'today.',
    ])
  })

  it('emits the whole answer at once with reduced motion', async () => {
    vi.mocked(createChatMessage).mockResolvedValue(reply())
    const { run } = setup({ reducedMotion: true })

    const chunks = await run('balance')

    expect(deltas(chunks)).toEqual([reply().answer])
  })

  it('appends the parts from the turn after the text', async () => {
    const answer = reply({ answer: 'Sending now', plan })
    vi.mocked(createChatMessage).mockResolvedValue(answer)
    const proposal: AgentDataPart = {
      type: 'data-notice',
      data: { text: 'Proposal', href: null },
    }
    const { run, turn } = setup({ extras: () => [proposal] })

    const chunks = await run('send 0.1 SOL')

    expect(turn.extras).toHaveBeenCalledWith(answer)
    const types = chunks.map((chunk) => chunk.type)
    expect(types.lastIndexOf('data-notice')).toBeGreaterThan(
      types.indexOf('text-end')
    )
    expect(chunks.findLast((chunk) => chunk.type === 'data-notice')).toEqual(
      proposal
    )
  })

  it('does not reset a replacement session after an aborted conflict', async () => {
    const controller = new AbortController()
    vi.mocked(createChatMessage).mockImplementationOnce(async () => {
      controller.abort()
      throw new ChatConflictError()
    })
    const { agent } = setup()
    await expect(
      sendChatMessage(agent, {
        message: 'hello',
        account: TEST_ADDRESSES.solana,
        chain: 'solana',
        signal: controller.signal,
      })
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(createReset).not.toHaveBeenCalled()
    expect(agent.setSession).not.toHaveBeenCalled()
  })

  it('reloads only on 409 and keeps the existing session history', async () => {
    vi.mocked(createChatMessage).mockRejectedValue(new ChatConflictError())
    vi.mocked(createReset).mockResolvedValue({ session: 'session-2' })
    const { run, agent } = setup()

    const chunks = await run('hello')

    expect(agent.reloadLogin).toHaveBeenCalledOnce()
    expect(createReset).not.toHaveBeenCalled()
    expect(agent.setSession).not.toHaveBeenCalled()
    expect(notices(chunks)).toEqual([ChatErrorDictionary.conflict])
    expect(deltas(chunks)).toEqual([])
  })

  it.each([
    ['quota', new QuotaError(), ChatErrorDictionary.quota],
    ['too long', new MessageTooLongError(), ChatErrorDictionary.tooLong],
    ['server', new AgentApiError(502), ChatCopyDictionary.unavailable],
  ])('maps a %s error to its copy', async (_name, error, copy) => {
    vi.mocked(createChatMessage).mockRejectedValue(error)
    const { run } = setup()

    expect(notices(await run('hello'))).toEqual([copy])
  })

  it('rejects when the wallet is locked so the chat can ask to unlock', async () => {
    const { agent, run } = setup()
    agent.ensureSession.mockRejectedValue(new LockedError())

    await expect(run('hello')).rejects.toBeInstanceOf(LockedError)
  })
})
