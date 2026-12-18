import type { ReactNode } from 'react'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'

import { AgentContext } from '@/providers/AgentProvider'
import type { AgentContextValue } from '@/providers/AgentProvider'
import { WALLET_UI_VERSION } from '@/shared/lib/walletUi'
import avalanche from '@/shared/lib/walletUi/fixtures/avalanche-portfolio.json'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { mockAgentAdapter } from '../../instances/mockAgentAdapter'
import { ApiRoutes } from '../../routes'

import { useChatMutation, useResetChatMutation } from './hooks'

import { ChatConflictError, SensitiveMessageError } from './index'

const createAgent = (): AgentContextValue => ({
  ensureLogin: vi.fn(async () => 'token'),
  ensureSession: vi.fn(async () => 'session-1'),
  reloadLogin: vi.fn(async () => 'token'),
  session: 'session-1',
  history: [],
  setSession: vi.fn(),
  logout: vi.fn(),
})

const createWrapper = (
  agent: AgentContextValue,
  client = new QueryClient({
    defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
  })
) => {
  const Wrapper = (props: { children: ReactNode }) => {
    const { children } = props
    return (
      <QueryClientProvider client={client}>
        <AgentContext value={agent}>{children}</AgentContext>
      </QueryClientProvider>
    )
  }
  return Wrapper
}

describe('useChatMutation', () => {
  let restore = () => {}

  afterEach(() => restore())

  it('rejects sensitive input before mutation caching or login', async () => {
    const client = new QueryClient()
    const agent = createAgent()
    const { result } = renderHook(() => useChatMutation(), {
      wrapper: createWrapper(agent, client),
    })
    await expect(
      result.current.send({
        message: 'abandon '.repeat(6),
        chain: 'avalanche',
        account: TEST_ADDRESSES.avalanche,
      })
    ).rejects.toBeInstanceOf(SensitiveMessageError)
    expect(client.getMutationCache().getAll()).toHaveLength(0)
    expect(agent.ensureSession).not.toHaveBeenCalled()
  })

  it('refreshes without erasing the conversation or retrying on 409', async () => {
    const mock = mockAgentAdapter((call) =>
      call.url === ApiRoutes.reset
        ? { status: 200, data: { session: 'session-2' } }
        : { status: 409 }
    )
    restore = mock.restore
    const agent = createAgent()
    const { result } = renderHook(() => useChatMutation(), {
      wrapper: createWrapper(agent),
    })

    let error: unknown = null
    await act(async () => {
      error = await result.current
        .send({ message: 'hi', chain: 'solana', account: 'acc' })
        .catch((e) => e)
    })

    expect(error).toBeInstanceOf(ChatConflictError)
    expect(mock.calls.map((call) => call.url)).toEqual([ApiRoutes.chat])
    expect(agent.reloadLogin).toHaveBeenCalledOnce()
    expect(agent.setSession).not.toHaveBeenCalled()
    await waitFor(() => expect(result.current.error).toBe(error))
  })

  it('sends with the current session and the EVM address on Avalanche', async () => {
    const mock = mockAgentAdapter(() => ({
      status: 200,
      data: {
        ...avalanche,
        ui: { ...avalanche.ui, account: TEST_ADDRESSES.avalanche },
      },
    }))
    restore = mock.restore
    const agent = {
      ...createAgent(),
      ensureSession: vi.fn(async () => avalanche.session),
    }
    const { result } = renderHook(() => useChatMutation(), {
      wrapper: createWrapper(agent),
    })

    await act(() =>
      result.current.send({
        message: 'supply 1 USDC',
        chain: 'avalanche',
        account: TEST_ADDRESSES.avalanche,
        evmAddress: TEST_ADDRESSES.avalanche,
      })
    )

    expect(agent.ensureSession).toHaveBeenCalled()
    expect(mock.calls[0]?.body).toEqual({
      session: avalanche.session,
      message: 'supply 1 USDC',
      chain: 'avalanche',
      evm_address: TEST_ADDRESSES.avalanche,
      avalancheActions: 1,
      uiVersion: WALLET_UI_VERSION,
    })
    expect(agent.setSession).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(result.current.data?.answer).toBe(avalanche.answer)
    )
  })
})

describe('useResetChatMutation', () => {
  let restore = () => {}

  afterEach(() => restore())

  it('stores the session returned by reset', async () => {
    restore = mockAgentAdapter(() => ({
      status: 200,
      data: { session: 'session-3' },
    })).restore
    const agent = createAgent()
    const { result } = renderHook(() => useResetChatMutation(), {
      wrapper: createWrapper(agent),
    })

    await act(() => result.current.reset())

    expect(agent.ensureLogin).toHaveBeenCalled()
    expect(agent.setSession).toHaveBeenCalledWith('session-3')
  })
})
