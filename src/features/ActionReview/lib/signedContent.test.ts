import { buildSignInMessage } from '@/shared/chains/solana/signInMessage'
import type { EvmAddress } from '@/shared/types/chain'
import type { RequestSource } from '@/shared/types/review'
import { TEST_ADDRESSES } from '@/test-utils/fakes'

import { SignedContentDictionary } from '../constants'

import { signedContent } from './signedContent'

const source: RequestSource = {
  type: 'dapp',
  origin: 'https://app.example',
  requestId: 'r1',
}

const toBase64 = (bytes: number[]) => btoa(String.fromCharCode(...bytes))

const utf8 = (text: string) => Array.from(new TextEncoder().encode(text))

const toHex = (bytes: number[]): EvmAddress =>
  `0x${bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('')}`

describe('signedContent', () => {
  it('decodes a readable Solana message', () => {
    const message = toBase64(utf8('Welcome to app.example\nNonce: 42 ✓'))

    expect(
      signedContent(
        { kind: 'solana.message', source, message },
        TEST_ADDRESSES.solana
      )
    ).toEqual({ type: 'text', text: 'Welcome to app.example\nNonce: 42 ✓' })
  })

  it('shows hex for a Solana message that is not text', () => {
    const message = toBase64([0, 1, 2, 255])

    expect(
      signedContent(
        { kind: 'solana.message', source, message },
        TEST_ADDRESSES.solana
      )
    ).toEqual({ type: 'hex', hex: '0x000102ff' })
  })

  it('decodes a readable personal_sign message', () => {
    expect(
      signedContent(
        {
          kind: 'evm.personalSign',
          source,
          message: toHex(utf8('Sign in to app.example')),
        },
        TEST_ADDRESSES.avalanche
      )
    ).toEqual({ type: 'text', text: 'Sign in to app.example' })
  })

  it('treats hidden direction controls as unreadable', () => {
    const message = toHex(utf8('pay \u202Eevil'))

    expect(
      signedContent(
        { kind: 'evm.personalSign', source, message },
        TEST_ADDRESSES.avalanche
      )
    ).toEqual({ type: 'hex', hex: message })
  })

  it('renders the full sign-in text', () => {
    const input = {
      domain: 'app.example',
      statement: 'Sign in to App',
      nonce: 'abc123',
      issuedAt: '2026-12-18T10:00:00Z',
    }

    expect(
      signedContent(
        { kind: 'solana.signIn', source, input },
        TEST_ADDRESSES.solana
      )
    ).toEqual({
      type: 'text',
      text: buildSignInMessage(input, TEST_ADDRESSES.solana),
    })
  })

  it('lists the typed data domain, primary type and message fields', () => {
    const typedData = JSON.stringify({
      types: {},
      domain: {
        name: 'USD Coin',
        version: '2',
        chainId: 43114,
        verifyingContract: '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E',
      },
      primaryType: 'Permit',
      message: {
        owner: TEST_ADDRESSES.avalanche,
        value: '1000000',
        nonce: 0,
        allowed: true,
        details: { deadline: 1, tags: ['a'] },
      },
    })

    expect(
      signedContent(
        { kind: 'evm.typedData', source, typedData },
        TEST_ADDRESSES.avalanche
      )
    ).toEqual({
      type: 'fields',
      rows: [
        { label: SignedContentDictionary.domain, value: 'USD Coin' },
        { label: SignedContentDictionary.chainId, value: '43114' },
        {
          label: SignedContentDictionary.verifyingContract,
          value: '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E',
        },
        { label: SignedContentDictionary.primaryType, value: 'Permit' },
        { label: 'owner', value: TEST_ADDRESSES.avalanche },
        { label: 'value', value: '1000000' },
        { label: 'nonce', value: '0' },
        { label: 'allowed', value: 'true' },
        { label: 'details', value: '{"deadline":1,"tags":["a"]}' },
      ],
    })
  })

  it('shows unparsable typed data as its raw text', () => {
    expect(
      signedContent(
        { kind: 'evm.typedData', source, typedData: 'not json' },
        TEST_ADDRESSES.avalanche
      )
    ).toEqual({ type: 'text', text: 'not json' })
  })

  it('has nothing to show for a transaction', () => {
    expect(
      signedContent(
        {
          kind: 'solana.transaction',
          source,
          transaction: 'AQ==',
          submit: false,
        },
        TEST_ADDRESSES.solana
      )
    ).toBeNull()
  })
})
