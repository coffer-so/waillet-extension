import type { SignRequest } from '@/shared/types/review'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { toDappResult } from './toDappResult'

const source = {
  type: 'dapp',
  origin: 'https://app.example',
  requestId: 'req-1',
} as const

const signIn: SignRequest = {
  kind: 'solana.signIn',
  source,
  input: { domain: 'app.example', statement: 'Héllo' },
}

const decodeBase64 = (value: string) =>
  new TextDecoder().decode(Uint8Array.from(atob(value), (c) => c.charCodeAt(0)))

describe('toDappResult', () => {
  it('builds the sign-in result from the signed message', () => {
    const result = toDappResult(
      'signIn',
      [signIn],
      [{ kind: 'signature', signature: 'c2ln' }],
      TEST_ADDRESSES.solana
    ) as { address: string; signedMessage: string; signature: string }

    expect(result.address).toBe(TEST_ADDRESSES.solana)
    expect(result.signature).toBe('c2ln')
    expect(decodeBase64(result.signedMessage)).toBe(
      `app.example wants you to sign in with your Solana account:\n${TEST_ADDRESSES.solana}\n\nHéllo`
    )
  })

  it('maps Solana results', () => {
    expect(
      toDappResult(
        'signMessage',
        [],
        [{ kind: 'signature', signature: 's' }],
        ''
      )
    ).toEqual({ signature: 's' })
    expect(
      toDappResult(
        'signTransaction',
        [],
        [{ kind: 'solana.signed', signedTransaction: 't' }],
        ''
      )
    ).toEqual({ signedTransaction: 't' })
    expect(
      toDappResult(
        'signAllTransactions',
        [],
        [
          { kind: 'solana.signed', signedTransaction: 'a' },
          { kind: 'solana.signed', signedTransaction: 'b' },
        ],
        ''
      )
    ).toEqual({ signedTransactions: ['a', 'b'] })
    expect(
      toDappResult(
        'signAndSendTransaction',
        [],
        [{ kind: 'solana.submitted', signature: 'sig58' }],
        ''
      )
    ).toEqual({ signature: 'sig58' })
  })

  it('maps EVM results to bare values', () => {
    expect(
      toDappResult(
        'eth_sendTransaction',
        [],
        [{ kind: 'evm.submitted', hash: '0xabc' }],
        ''
      )
    ).toBe('0xabc')
    expect(
      toDappResult(
        'personal_sign',
        [],
        [{ kind: 'signature', signature: '0x1' }],
        ''
      )
    ).toBe('0x1')
    expect(
      toDappResult(
        'eth_signTypedData_v4',
        [],
        [{ kind: 'signature', signature: '0x2' }],
        ''
      )
    ).toBe('0x2')
  })

  it('throws when the result kind does not fit the method', () => {
    expect(() =>
      toDappResult(
        'signTransaction',
        [],
        [{ kind: 'signature', signature: 's' }],
        ''
      )
    ).toThrow()
  })
})
