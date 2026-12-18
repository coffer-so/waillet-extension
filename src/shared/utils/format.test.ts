import { formatSignedDelta, formatTokenAmount, shortenAddress } from './format'

describe('formatTokenAmount', () => {
  it('formats with thousands separators and trims trailing zeros', () => {
    expect(formatTokenAmount(1234567_500000n, 6)).toBe('1,234,567.5')
    expect(formatTokenAmount(20_000000n, 6)).toBe('20')
  })

  it('rounds to the maximum fraction digits with integer math', () => {
    expect(formatTokenAmount(1_234567891n, 9)).toBe('1.2346')
    expect(formatTokenAmount(1_234567891n, 9, 2)).toBe('1.23')
    expect(formatTokenAmount(999999n, 6, 4)).toBe('1')
  })

  it('shows <0.0001 for a non-zero amount that rounds to zero', () => {
    expect(formatTokenAmount(1n, 9)).toBe('<0.0001')
    expect(formatTokenAmount(0n, 9)).toBe('0')
  })

  it('keeps the sign of negative amounts', () => {
    expect(formatTokenAmount(-1500_000000n, 6)).toBe('-1,500')
  })
})

describe('shortenAddress', () => {
  it('keeps head and tail around an ellipsis', () => {
    expect(shortenAddress('6Mu7abcdefghijkly1Q8')).toBe('6Mu7…y1Q8')
    expect(
      shortenAddress('0x9858EfFD232B4033E47d90003D41EC34EcaEda94', 6, 4)
    ).toBe('0x9858…da94')
  })

  it('returns short values unchanged', () => {
    expect(shortenAddress('abc123')).toBe('abc123')
  })
})

describe('formatSignedDelta', () => {
  it('prefixes the sign and appends the symbol', () => {
    expect(formatSignedDelta(-20_000000n, 6, 'USDC')).toBe('-20 USDC')
    expect(formatSignedDelta(500000000n, 9, 'SOL')).toBe('+0.5 SOL')
  })
})
