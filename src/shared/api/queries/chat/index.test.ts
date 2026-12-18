import { WALLET_UI_VERSION } from '@/shared/lib/walletUi'
import avalanche from '@/shared/lib/walletUi/fixtures/avalanche-portfolio.json'
import reply from '@/shared/lib/walletUi/fixtures/builder.json'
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

describe('createChatMessage', () => {
  let restore = () => {}

  afterEach(() => restore())

  it('sends session, message and chain for Solana without evm_address', async () => {
    const mock = mockAgentAdapter(() => ({ status: 200, data: reply }))
    restore = mock.restore

    const result = await createChatMessage({
      session: reply.session,
      message: '  hello  ',
      chain: 'solana',
      account: reply.ui.account,
      evm_address: TEST_ADDRESSES.avalanche,
    })

    expect(result).toEqual(reply)
    expect(mock.calls[0]?.method).toBe('post')
    expect(mock.calls[0]?.url).toBe(ApiRoutes.chat)
    expect(mock.calls[0]?.body).toEqual({
      session: reply.session,
      message: 'hello',
      chain: 'solana',
      uiVersion: WALLET_UI_VERSION,
    })
  })

  it('adds evm_address for Avalanche', async () => {
    const data = {
      ...avalanche,
      ui: { ...avalanche.ui, account: TEST_ADDRESSES.avalanche },
    }
    const mock = mockAgentAdapter(() => ({ status: 200, data }))
    restore = mock.restore

    await createChatMessage({
      session: data.session,
      message: 'supply 1 USDC',
      chain: 'avalanche',
      account: TEST_ADDRESSES.avalanche,
      evm_address: TEST_ADDRESSES.avalanche,
    })

    expect(mock.calls[0]?.body).toEqual({
      session: data.session,
      message: 'supply 1 USDC',
      chain: 'avalanche',
      evm_address: TEST_ADDRESSES.avalanche,
      avalancheActions: 1,
      uiVersion: WALLET_UI_VERSION,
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

  it('accepts a non-secret message of exactly 1 024 units', async () => {
    const mock = mockAgentAdapter(() => ({ status: 200, data: reply }))
    restore = mock.restore

    await createChatMessage({
      session: reply.session,
      message: 'USDC'.padEnd(1024, '.'),
      chain: 'solana',
      account: reply.ui.account,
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
