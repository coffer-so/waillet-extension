import {
  createFakeKeys,
  TEST_ADDRESSES,
  TEST_MNEMONIC,
} from '@/test-utils/fakes'

import { deriveKeys } from './derive'

describe('deriveKeys', () => {
  it('derives the Avalanche address at m/44/60/0/0/0', () => {
    expect(deriveKeys(TEST_MNEMONIC).avalanche.address).toBe(
      TEST_ADDRESSES.avalanche
    )
  })

  it('derives the Solana address at m/44/501/0/0', () => {
    expect(deriveKeys(TEST_MNEMONIC).solana.address).toBe(TEST_ADDRESSES.solana)
  })

  it('returns a 64-byte Solana secret key and a 32-byte EVM private key', () => {
    const keys = deriveKeys(TEST_MNEMONIC)
    expect(keys.solana.secretKey).toHaveLength(64)
    expect(keys.avalanche.privateKey).toHaveLength(32)
  })

  it('matches the reference key bytes of the test vector', () => {
    const keys = deriveKeys(TEST_MNEMONIC)
    const reference = createFakeKeys()
    expect(keys.solana.secretKey).toEqual(reference.solana.secretKey)
    expect(keys.avalanche.privateKey).toEqual(reference.avalanche.privateKey)
  })
})
