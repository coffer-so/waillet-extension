import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { AgentApiError } from '../../instances/agent'
import { mockAgentAdapter } from '../../instances/mockAgentAdapter'
import { ApiRoutes } from '../../routes'

import {
  ChatConflictError,
  ChatErrorDictionary,
  createChatMessage,
  createReset,
  MessageTooLongError,
  QuotaError,
} from './index'

const reply = {
  session: 'session-1',
  answer: 'ok',
  plan: null,
  action: null,
}

describe('createChatMessage', () => {
  let restore = () => {}

  afterEach(() => restore())

  it.skip('sends session, message and chain for Solana without evm_address', async () => {
    const mock = mockAgentAdapter(() => ({ status: 200, data: reply }))
    restore = mock.restore

    const result = await createChatMessage({
      session: 'session-1',
      message: '  hello  ',
      chain: 'solana',
      account: 'acc',
      evm_address: TEST_ADDRESSES.avalanche,
    })

    expect(result).toEqual(reply)
    expect(mock.calls[0]?.method).toBe('post')
    expect(mock.calls[0]?.url).toBe(ApiRoutes.chat)
    expect(mock.calls[0]?.body).toEqual({
      session: 'session-1',
      message: 'hello',
      chain: 'solana',
    })
  })

  it.skip('adds evm_address for Avalanche', async () => {
    const mock = mockAgentAdapter(() => ({ status: 200, data: reply }))
    restore = mock.restore

    await createChatMessage({
      session: 'session-1',
      message: 'supply 1 USDC',
      chain: 'avalanche',
      account: 'acc',
      evm_address: TEST_ADDRESSES.avalanche,
    })

    expect(mock.calls[0]?.body).toEqual({
      session: 'session-1',
      message: 'supply 1 USDC',
      chain: 'avalanche',
      evm_address: TEST_ADDRESSES.avalanche,
    })
  })

  it('maps 409 to ChatConflictError', async () => {
    restore = mockAgentAdapter(() => ({ status: 409 })).restore

    await expect(
      createChatMessage({
        session: 's',
        message: 'hi',
        chain: 'solana',
        account: 'acc',
      })
    ).rejects.toBeInstanceOf(ChatConflictError)
  })

  it('maps 429 to QuotaError with the dictionary message', async () => {
    restore = mockAgentAdapter(() => ({ status: 429 })).restore

    const error = await createChatMessage({
      session: 's',
      message: 'hi',
      chain: 'solana',
      account: 'acc',
    }).catch((e) => e)

    expect(error).toBeInstanceOf(QuotaError)
    expect(error.message).toBe('Chat limit reached. Try again later.')
    expect(error.message).toBe(ChatErrorDictionary.quota)
  })

  it('keeps other statuses as AgentApiError', async () => {
    restore = mockAgentAdapter(() => ({ status: 502 })).restore

    const error = await createChatMessage({
      session: 's',
      message: 'hi',
      chain: 'solana',
      account: 'acc',
    }).catch((e) => e)

    expect(error).toBeInstanceOf(AgentApiError)
    expect(error.status).toBe(502)
  })

  it('rejects a message over 1 024 units before any request', async () => {
    const mock = mockAgentAdapter(() => ({ status: 200, data: reply }))
    restore = mock.restore

    await expect(
      createChatMessage({
        session: 's',
        message: 'a'.repeat(1025),
        chain: 'solana',
        account: 'acc',
      })
    ).rejects.toBeInstanceOf(MessageTooLongError)
    expect(mock.calls).toHaveLength(0)
  })

  it.skip('accepts a message of exactly 1 024 units', async () => {
    const mock = mockAgentAdapter(() => ({ status: 200, data: reply }))
    restore = mock.restore

    await createChatMessage({
      session: 's',
      message: 'a'.repeat(1024),
      chain: 'solana',
      account: 'acc',
    })

    expect(mock.calls).toHaveLength(1)
  })
})

describe('createReset', () => {
  let restore = () => {}

  afterEach(() => restore())

  it('posts the reset without a body and returns the new session', async () => {
    const mock = mockAgentAdapter(() => ({
      status: 200,
      data: { session: 'session-2' },
    }))
    restore = mock.restore

    expect(await createReset()).toEqual({ session: 'session-2' })
    expect(mock.calls[0]?.method).toBe('post')
    expect(mock.calls[0]?.url).toBe(ApiRoutes.reset)
    expect(mock.calls[0]?.body).toBeUndefined()
  })
})
