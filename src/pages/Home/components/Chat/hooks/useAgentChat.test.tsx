import type { ReactNode } from 'react'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'

import { AgentContext } from '@/providers/AgentProvider'
import type { AgentContextValue } from '@/providers/AgentProvider'
import { ModalProvider } from '@/providers/ModalProvider'
import { useNetwork } from '@/providers/NetworkProvider'
import type { NetworkContextValue } from '@/providers/NetworkProvider'
import { useSession } from '@/providers/SessionProvider'
import type { SessionContextValue } from '@/providers/SessionProvider'
import { AgentApiError } from '@/shared/api/instances/agent'
import { ChatErrorDictionary } from '@/shared/api/queries/chat'
import transfer from '@/shared/lib/walletUi/fixtures/solana-send.json'
import type { ChatReply } from '@/shared/types/agent'

import type { AgentMessage } from '../components/MessagePart'

import { useAgentChat } from './useAgentChat'

vi.mock('@/providers/SessionProvider', () => ({ useSession: vi.fn() }))
vi.mock('@/providers/NetworkProvider', () => ({ useNetwork: vi.fn() }))
const post = vi.hoisted(() => vi.fn())
vi.mock('@/shared/api/instances/agent', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  agentApi: { post },
}))

const chatId = transfer.session
const addresses = {
  solana: transfer.ui.account,
  avalanche: '0x1111111111111111111111111111111111111111' as const,
}

const reply = (answer: string): ChatReply => ({
  session: chatId,
  answer,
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
})

const texts = (messages: AgentMessage[]) =>
  messages.map(
    (message) =>
      `${message.role}:${message.parts
        .flatMap((part) => (part.type === 'text' ? [part.text] : []))
        .join('')}`
  )

const setup = (initial: Partial<AgentContextValue>) => {
  let agent: AgentContextValue = {
    ensureLogin: vi.fn(async () => 'token'),
    ensureSession: vi.fn(async () => agent.session ?? chatId),
    reloadLogin: vi.fn(async () => 'token'),
    session: chatId,
    history: [],
    setSession: vi.fn(),
    logout: vi.fn(),
    ...initial,
  }
  const network: NetworkContextValue = {
    activeChain: 'solana',
    setActiveChain: vi.fn(async () => {}),
    onChainChange: vi.fn(() => () => {}),
  }
  const session: SessionContextValue = {
    status: 'unlocked',
    addresses,
    unlock: vi.fn(async () => {}),
    lock: vi.fn(async () => {}),
    createWallet: vi.fn(async () => {}),
    resetWallet: vi.fn(async () => {}),
  }
  vi.mocked(useNetwork).mockReturnValue(network)
  vi.mocked(useSession).mockReturnValue(session)
  const client = new QueryClient()
  const Wrapper = (props: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <AgentContext value={agent}>
        <ModalProvider>{props.children}</ModalProvider>
      </AgentContext>
    </QueryClientProvider>
  )
  const hook = renderHook(() => useAgentChat(), { wrapper: Wrapper })
  const update = (next: Partial<AgentContextValue>) => {
    agent = { ...agent, ...next }
    hook.rerender()
  }
  return { hook, update }
}

beforeEach(() => {
  post.mockImplementation(async (_url: string, body: { message: string }) => ({
    data: reply(`answer to ${body.message}`),
  }))
})

afterEach(() => vi.clearAllMocks())

describe('useAgentChat session continuity', () => {
  it('keeps the full active chat visible across reopen', async () => {
    const history = Array.from(
      { length: 24 },
      (_, n): [string, string] => [`q${n}`, `a${n}`]
    )
    const { hook } = setup({ history })
    await waitFor(() => expect(hook.result.current.data).toHaveLength(48))
    expect(texts(hook.result.current.data)[0]).toBe('user:q0')
    expect(texts(hook.result.current.data).at(-1)).toBe('assistant:a23')
  })

  it('shows server history on open as plain question and answer turns', async () => {
    const { hook } = setup({ history: [['q1', 'a1']] })

    await waitFor(() =>
      expect(texts(hook.result.current.data)).toEqual([
        'user:q1',
        'assistant:a1',
      ])
    )
    expect(hook.result.current.lastMessageId).toBeNull()
  })

  it('does not duplicate live turns when a login refresh returns them', async () => {
    const { hook, update } = setup({ history: [['q1', 'a1']] })

    act(() => {
      hook.result.current.send('q2')
    })
    await waitFor(() => expect(hook.result.current.status).toBe('ready'))
    await waitFor(() =>
      expect(texts(hook.result.current.data)).toContain(
        'assistant:answer to q2'
      )
    )

    // Same session, refreshed token: the server now also returns turn q2.
    update({
      history: [
        ['q1', 'a1'],
        ['q2', 'answer to q2'],
      ],
    })

    expect(texts(hook.result.current.data)).toEqual([
      'user:q1',
      'assistant:a1',
      'user:q2',
      'assistant:answer to q2',
    ])
  })

  it('clears the view on a new session and never restores the old history', async () => {
    const { hook, update } = setup({ history: [['old q', 'old a']] })
    await waitFor(() =>
      expect(texts(hook.result.current.data)).toContain('user:old q')
    )

    update({ session: '11111111-1111-4111-8111-111111111111', history: [] })

    await waitFor(() => expect(hook.result.current.data).toEqual([]))
  })

  it('replaces stale live turns with the competing same-session reply on 409', async () => {
    const reloadLogin = vi.fn(async () => 'token')
    const { hook, update } = setup({ reloadLogin })
    act(() => {
      hook.result.current.send('q1')
    })
    await waitFor(() =>
      expect(texts(hook.result.current.data)).toContain(
        'assistant:answer to q1'
      )
    )
    post.mockRejectedValueOnce(new AgentApiError(409))
    act(() => {
      hook.result.current.send('rejected')
    })
    await waitFor(() => expect(reloadLogin).toHaveBeenCalledOnce())
    update({
      history: [
        ['q1', 'answer to q1'],
        ['other turn', 'competing reply'],
      ],
    })
    await waitFor(() => {
      const messages = hook.result.current.data
      expect(texts(messages)).toEqual([
        'user:q1',
        'assistant:answer to q1',
        'user:other turn',
        'assistant:competing reply',
        'assistant:',
      ])
      expect(messages.at(-1)?.parts).toContainEqual(
        expect.objectContaining({
          type: 'data-notice',
          data: { text: ChatErrorDictionary.conflict, href: null },
        })
      )
    })
    expect(post).toHaveBeenCalledTimes(2)
  })

  it('clears the view on logout and reloads only the server history', async () => {
    const { hook, update } = setup({ history: [['q1', 'a1']] })
    act(() => {
      hook.result.current.send('q2')
    })
    await waitFor(() =>
      expect(texts(hook.result.current.data)).toContain(
        'assistant:answer to q2'
      )
    )

    update({ session: null, history: [] })
    await waitFor(() => expect(hook.result.current.data).toEqual([]))

    update({
      session: chatId,
      history: [
        ['q1', 'a1'],
        ['q2', 'answer to q2'],
      ],
    })
    await waitFor(() =>
      expect(texts(hook.result.current.data)).toEqual([
        'user:q1',
        'assistant:a1',
        'user:q2',
        'assistant:answer to q2',
      ])
    )
    expect(hook.result.current.lastMessageId).toBeNull()
  })
})
