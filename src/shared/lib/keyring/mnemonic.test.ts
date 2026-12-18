import { TEST_MNEMONIC } from '@/test-utils/fakes'

import { generateMnemonic, validateMnemonic } from './mnemonic'

describe('mnemonic', () => {
  it('generates 12 valid words', () => {
    const mnemonic = generateMnemonic()
    expect(mnemonic.split(' ')).toHaveLength(12)
    expect(validateMnemonic(mnemonic)).toBe(true)
  })

  it('accepts the public test vector', () => {
    expect(validateMnemonic(TEST_MNEMONIC)).toBe(true)
  })

  it('rejects a phrase with one changed word', () => {
    const changed = TEST_MNEMONIC.replace(/about$/, 'abandon')
    expect(validateMnemonic(changed)).toBe(false)
  })
})
