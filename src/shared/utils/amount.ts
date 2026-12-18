const DECIMAL_PATTERN = /^\d+(\.\d+)?$/

export const parseDecimalAmount = (value: string, decimals: number): bigint => {
  const trimmed = value.trim()
  if (!DECIMAL_PATTERN.test(trimmed)) {
    throw new Error(`Invalid amount: ${value}`)
  }
  const [whole = '0', fraction = ''] = trimmed.split('.')
  if (fraction.length > decimals) {
    throw new Error(`Too many decimal places: ${value}`)
  }
  return BigInt(whole + fraction.padEnd(decimals, '0'))
}

export const formatRawAmount = (raw: bigint, decimals: number): string => {
  const negative = raw < 0n
  const digits = (negative ? -raw : raw).toString().padStart(decimals + 1, '0')
  const whole = digits.slice(0, digits.length - decimals)
  const fraction = digits.slice(digits.length - decimals).replace(/0+$/, '')
  const body = fraction.length > 0 ? `${whole}.${fraction}` : whole
  return negative ? `-${body}` : body
}
