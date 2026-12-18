import type { PendingDappRequest } from '@/shared/lib/messaging/protocol'
import { RpcError } from '@/shared/lib/messaging/protocol'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { INVALID_PARAMS } from '../constants'

import { toSignRequests } from './toSignRequests'

const origin = 'https://app.example'
const source = { type: 'dapp', origin, requestId: 'req-1' } as const

const pending = (
  method: PendingDappRequest['method'],
  params: unknown
): PendingDappRequest => ({
  id: 'req-1',
  chain:
    method.startsWith('eth_') || method === 'personal_sign'
      ? 'avalanche'
      : 'solana',
  method,
  params,
  origin,
  tabId: 7,
  address:
    method.startsWith('eth_') || method === 'personal_sign'
      ? TEST_ADDRESSES.avalanche
      : TEST_ADDRESSES.solana,
  createdAt: 1,
})

const solana = TEST_ADDRESSES.solana
const evm = TEST_ADDRESSES.avalanche
const pool = '0x794a61358D6845594F94dc1DB02A252b5b4814aD'

describe('toSignRequests', () => {
  it('maps signTransaction to a transaction that is not submitted', () => {
    expect(
      toSignRequests(
        pending('signTransaction', { transaction: 'AQ==' }),
        solana
      )
    ).toEqual({
      requests: [
        {
          kind: 'solana.transaction',
          source,
          transaction: 'AQ==',
          submit: false,
        },
      ],
    })
  })

  it('maps signAndSendTransaction to a submitted transaction', () => {
    expect(
      toSignRequests(
        pending('signAndSendTransaction', { transaction: 'AQ==' }),
        solana
      )
    ).toEqual({
      requests: [
        {
          kind: 'solana.transaction',
          source,
          transaction: 'AQ==',
          submit: true,
        },
      ],
    })
  })

  it('maps signAllTransactions to one request per transaction', () => {
    const result = toSignRequests(
      pending('signAllTransactions', { transactions: ['AQ==', 'Ag=='] }),
      solana
    )

    expect(result).toEqual({
      requests: [
        {
          kind: 'solana.transaction',
          source,
          transaction: 'AQ==',
          submit: false,
        },
        {
          kind: 'solana.transaction',
          source,
          transaction: 'Ag==',
          submit: false,
        },
      ],
    })
  })

  it('maps signMessage and signIn, filling an empty sign-in domain', () => {
    expect(
      toSignRequests(pending('signMessage', { message: 'aGk=' }), solana)
    ).toEqual({
      requests: [{ kind: 'solana.message', source, message: 'aGk=' }],
    })
    expect(
      toSignRequests(
        pending('signIn', { input: { statement: 'Hi', domain: '' } }),
        solana
      )
    ).toEqual({
      requests: [
        {
          kind: 'solana.signIn',
          source,
          input: { statement: 'Hi', domain: 'app.example' },
        },
      ],
    })
    expect(
      toSignRequests(
        pending('signIn', { input: { domain: 'other.example' } }),
        solana
      )
    ).toMatchObject({
      requests: [{ input: { domain: 'other.example' } }],
    })
  })

  it('maps eth_sendTransaction to an EVM transaction', () => {
    expect(
      toSignRequests(
        pending('eth_sendTransaction', [
          {
            from: evm.toLowerCase(),
            to: pool,
            data: '0x617ba037',
            value: '0x0',
            gas: '0x5208',
            chainId: '0xa86a',
          },
        ]),
        evm
      )
    ).toEqual({
      requests: [
        {
          kind: 'evm.transaction',
          source,
          transaction: {
            to: pool,
            data: '0x617ba037',
            value: '0x0',
            gas: '0x5208',
          },
        },
      ],
    })
  })

  it('rejects eth_sendTransaction from another account with 4100', () => {
    expect(
      toSignRequests(
        pending('eth_sendTransaction', [{ from: pool, to: pool }]),
        evm
      )
    ).toEqual({ error: RpcError.unauthorized })
  })

  it('maps personal_sign and eth_signTypedData_v4', () => {
    expect(
      toSignRequests(pending('personal_sign', ['0x6869', evm]), evm)
    ).toEqual({
      requests: [{ kind: 'evm.personalSign', source, message: '0x6869' }],
    })
    expect(toSignRequests(pending('personal_sign', ['hi', evm]), evm)).toEqual({
      requests: [{ kind: 'evm.personalSign', source, message: '0x6869' }],
    })
    const typed = { primaryType: 'Mail', domain: {}, types: {}, message: {} }
    expect(
      toSignRequests(
        pending('eth_signTypedData_v4', [evm, JSON.stringify(typed)]),
        evm
      )
    ).toEqual({
      requests: [
        { kind: 'evm.typedData', source, typedData: JSON.stringify(typed) },
      ],
    })
  })

  it('rejects signatures for another account with 4100', () => {
    expect(
      toSignRequests(pending('personal_sign', ['0x6869', pool]), evm)
    ).toEqual({ error: RpcError.unauthorized })
    expect(
      toSignRequests(pending('eth_signTypedData_v4', [pool, '{}']), evm)
    ).toEqual({ error: RpcError.unauthorized })
  })

  it.each([
    ['signTransaction', {}],
    ['signAllTransactions', { transactions: [] }],
    ['signMessage', { message: 1 }],
    ['signIn', null],
    ['eth_sendTransaction', []],
    ['eth_sendTransaction', [{ to: 'nope' }]],
    ['eth_sendTransaction', [{ to: pool, value: 5 }]],
    ['personal_sign', []],
  ] as const)('answers invalid params for %s %j', (method, params) => {
    expect(
      toSignRequests(
        pending(method, params),
        method.startsWith('eth_') || method === 'personal_sign' ? evm : solana
      )
    ).toEqual({ error: INVALID_PARAMS })
  })

  it('answers unsupported for a method without a signature', () => {
    expect(toSignRequests(pending('eth_chainId', []), evm)).toEqual({
      error: RpcError.unsupported,
    })
  })
})
