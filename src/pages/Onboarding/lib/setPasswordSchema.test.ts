import { setPasswordSchema } from './setPasswordSchema'

describe('setPasswordSchema', () => {
  it('accepts 8 or more characters with an equal confirmation', () => {
    expect(
      setPasswordSchema.safeParse({ password: '12345678', confirm: '12345678' })
        .success
    ).toBe(true)
  })

  it('rejects fewer than 8 characters', () => {
    const result = setPasswordSchema.safeParse({
      password: '1234567',
      confirm: '1234567',
    })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.path).toEqual(['password'])
    expect(result.error?.issues[0]?.message).toBe('Use at least 8 characters')
  })

  it('rejects a different confirmation', () => {
    const result = setPasswordSchema.safeParse({
      password: '12345678',
      confirm: '12345679',
    })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.path).toEqual(['confirm'])
    expect(result.error?.issues[0]?.message).toBe('Passwords do not match')
  })
})
