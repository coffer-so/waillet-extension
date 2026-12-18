import { TEST_MNEMONIC } from '@/test-utils/fakes'

import { importSchema } from './importSchema'

describe('importSchema', () => {
  it('normalises case and whitespace of a valid phrase', () => {
    const result = importSchema.safeParse({
      phrase: `  ${TEST_MNEMONIC.toUpperCase().replaceAll(' ', '   ')}\n`,
    })
    expect(result.success).toBe(true)
    expect(result.data?.phrase).toBe(TEST_MNEMONIC)
  })

  it('rejects a phrase with a bad checksum', () => {
    const result = importSchema.safeParse({
      phrase: TEST_MNEMONIC.replace('about', 'abandon'),
    })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toBe(
      'Recovery phrase is not valid'
    )
  })
})
