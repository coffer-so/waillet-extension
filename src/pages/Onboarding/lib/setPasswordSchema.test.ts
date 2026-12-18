import { setPasswordSchema } from './setPasswordSchema'

describe('setPasswordSchema', () => {
  it.each(['Stronger!2048', 'correct horse battery'])(
    'accepts a complex password or passphrase',
    (password) => {
      expect(
        setPasswordSchema.safeParse({ password, confirm: password }).success
      ).toBe(true)
    }
  )
  it.each([
    '12345678',
    '1234567890123456',
    'aaaaaaaaaA1!',
    'Abcde1Abcde1',
    '            ',
  ])('rejects short or predictable passwords', (password) => {
    const checked = setPasswordSchema.safeParse({ password, confirm: password })
    expect(checked.success).toBe(false)
    expect(checked.error?.issues[0]?.path).toEqual(['password'])
  })
  it('rejects a different confirmation', () => {
    const result = setPasswordSchema.safeParse({
      password: 'Stronger!2048',
      confirm: 'Stronger!2049',
    })
    expect(result.error?.issues[0]?.path).toEqual(['confirm'])
  })
})
