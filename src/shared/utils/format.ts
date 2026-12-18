import { formatRawAmount } from '@/shared/utils/amount'

const groupThousands = (whole: string) =>
  whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')

const roundToDigits = (raw: bigint, decimals: number, digits: number) => {
  if (decimals <= digits) return { value: raw, decimals }
  const scale = 10n ** BigInt(decimals - digits)
  return { value: (raw + scale / 2n) / scale, decimals: digits }
}

const smallestShown = (digits: number) =>
  digits > 0 ? `<0.${'0'.repeat(digits - 1)}1` : '<1'

export const formatTokenAmount = (
  raw: bigint,
  decimals: number,
  maximumFractionDigits = 4
): string => {
  const negative = raw < 0n
  const absolute = negative ? -raw : raw
  const rounded = roundToDigits(absolute, decimals, maximumFractionDigits)
  if (absolute > 0n && rounded.value === 0n) {
    return `${negative ? '-' : ''}${smallestShown(maximumFractionDigits)}`
  }
  const [whole = '0', fraction] = formatRawAmount(
    rounded.value,
    rounded.decimals
  ).split('.')
  const body = fraction
    ? `${groupThousands(whole)}.${fraction}`
    : groupThousands(whole)
  return negative && rounded.value > 0n ? `-${body}` : body
}

export const shortenAddress = (address: string, head = 4, tail = 4): string =>
  address.length <= head + tail + 1
    ? address
    : `${address.slice(0, head)}…${address.slice(-tail)}`

export const formatSignedDelta = (
  raw: bigint,
  decimals: number,
  symbol: string
): string => {
  const sign = raw < 0n ? '-' : '+'
  const amount = formatTokenAmount(raw < 0n ? -raw : raw, decimals)
  return raw === 0n ? `0 ${symbol}` : `${sign}${amount} ${symbol}`
}
