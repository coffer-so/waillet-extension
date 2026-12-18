const usdFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const percentFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const signOf = (value: number) => {
  if (value > 0) return '+'
  if (value < 0) return '-'
  return ''
}

export const formatUsd = (value: number) => usdFormatter.format(value)

export const formatSignedUsd = (value: number) =>
  `${signOf(value)}${usdFormatter.format(Math.abs(value))}`

export const formatSignedPercent = (value: number) =>
  `${signOf(value)}${percentFormatter.format(Math.abs(value))}%`
