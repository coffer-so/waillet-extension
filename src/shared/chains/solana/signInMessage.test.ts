import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { buildSignInMessage } from './signInMessage'

const address = TEST_ADDRESSES.solana

describe('buildSignInMessage', () => {
  it('writes every Sign-In-With-Solana field in order', () => {
    const text = buildSignInMessage(
      {
        domain: 'app.coffer.so',
        address,
        statement: 'Sign in to Coffer',
        uri: 'https://app.coffer.so/login',
        version: '1',
        chainId: 'solana:mainnet',
        nonce: 'abc12345',
        issuedAt: '2026-12-18T10:00:00.000Z',
        expirationTime: '2026-12-18T10:10:00.000Z',
        notBefore: '2026-12-18T09:59:00.000Z',
        requestId: 'req-1',
        resources: ['https://app.coffer.so/terms', 'ipfs://cid'],
      },
      address
    )

    expect(text).toBe(
      [
        'app.coffer.so wants you to sign in with your Solana account:',
        address,
        '',
        'Sign in to Coffer',
        '',
        'URI: https://app.coffer.so/login',
        'Version: 1',
        'Chain ID: solana:mainnet',
        'Nonce: abc12345',
        'Issued At: 2026-12-18T10:00:00.000Z',
        'Expiration Time: 2026-12-18T10:10:00.000Z',
        'Not Before: 2026-12-18T09:59:00.000Z',
        'Request ID: req-1',
        'Resources:',
        '- https://app.coffer.so/terms',
        '- ipfs://cid',
      ].join('\n')
    )
  })

  it('fills the wallet address and skips absent fields', () => {
    expect(buildSignInMessage({ domain: 'example.com' }, address)).toBe(
      `example.com wants you to sign in with your Solana account:\n${address}`
    )
    expect(
      buildSignInMessage({ domain: 'example.com', nonce: 'n1' }, address)
    ).toBe(
      `example.com wants you to sign in with your Solana account:\n${address}\n\nNonce: n1`
    )
  })

  it('rejects another address or a missing domain', () => {
    expect(() =>
      buildSignInMessage(
        {
          domain: 'example.com',
          address: 'So11111111111111111111111111111111111111112',
        },
        address
      )
    ).toThrow()
    expect(() => buildSignInMessage({}, address)).toThrow()
  })
})
