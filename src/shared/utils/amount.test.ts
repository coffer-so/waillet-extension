import { formatRawAmount, parseDecimalAmount } from './amount'

describe('amount', () => {
  it('parses decimal strings with integer math', () => {
    expect(parseDecimalAmount('0.1', 9)).toBe(100_000_000n)
    expect(parseDecimalAmount('20', 6)).toBe(20_000_000n)
    expect(parseDecimalAmount('1.000001', 6)).toBe(1_000_001n)
  })

  it('rejects malformed or over-precise amounts', () => {
    expect(() => parseDecimalAmount('1,5', 6)).toThrow()
    expect(() => parseDecimalAmount('-1', 6)).toThrow()
    expect(() => parseDecimalAmount('0.0000001', 6)).toThrow()
  })

  it('formats raw amounts without float rounding', () => {
    expect(formatRawAmount(100_000_000n, 9)).toBe('0.1')
    expect(formatRawAmount(-20_000_000n, 6)).toBe('-20')
    expect(formatRawAmount(1n, 18)).toBe('0.000000000000000001')
  })
})
