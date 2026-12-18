import { SolanaMints } from '@/shared/constants/tokens'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { replyParts } from './blockParts'

const ADDR = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'

const parts = (message: string, sendMessage?: string | null) =>
  replyParts({
    reply: {
      answer: `Sending to ${TEST_ADDRESSES.solana}`,
      action: null,
      session: 'session-1',
      plan: null,
      suggestions: [],
      ui: {
        version: 1,
        id: '00000000-0000-4000-8000-000000000000',
        chain: 'solana',
        account: TEST_ADDRESSES.solana,
        issuedAt: 0,
        blocks: [
          { type: 'text', source: 'answer' },
          {
            type: 'builder',
            family: 'send',
            operation: 'send',
            control: 'open',
          },
        ],
      },
    },
    addresses: TEST_ADDRESSES,
    message,
    ...(sendMessage === undefined ? {} : { sendMessage }),
    receivedAt: 0,
    nextId: () => 'one',
  })

describe('send builder prefill', () => {
  it('prefills from the user message, never the reply', () => {
    expect(parts(`send 0.01 SOL to ${ADDR}`).builders[0]?.prefill).toEqual({
      recipient: ADDR,
      amount: '0.01',
      asset: 'native',
    })
    expect(parts(`send 2 USDC to ${ADDR}`).builders[0]?.prefill).toEqual({
      recipient: ADDR,
      amount: '2',
      asset: SolanaMints.USDC,
    })
  })

  it('uses a confirmed prior directive only as an editable form', () => {
    const result = parts('делай', `send 0.01 SOL to ${ADDR}`)
    expect(result.builders[0]?.prefill).toEqual({
      recipient: ADDR,
      amount: '0.01',
      asset: 'native',
    })
    expect(result.builders[0]?.intent).toBeNull()
    expect(result.transactions).toEqual([])
  })

  it('opens a blank form when nothing safe can be prefilled', () => {
    for (const to of [
      TEST_ADDRESSES.solana,
      '11111111111111111111111111111111',
    ])
      expect(parts(`send 1 SOL to ${to}`).builders[0]?.prefill).toBeNull()
    expect(parts('делай', null).builders[0]?.prefill).toBeNull()
    expect(parts('send').builders[0]?.prefill).toBeNull()
    expect(
      parts(`don't send 0.01 SOL to ${ADDR}`).builders[0]?.prefill ?? null
    ).toBeNull()
  })
})
