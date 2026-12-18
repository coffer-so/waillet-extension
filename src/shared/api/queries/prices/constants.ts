export const PriceRoutes = {
  jupiter: 'https://lite-api.jup.ag/price/v3',
  coingecko: 'https://api.coingecko.com/api/v3/simple/price',
} as const

export const COINGECKO_AVAX_ID = 'avalanche-2'

export const PRICES_REFETCH_MS = 60_000

export const PriceQueryKeys = {
  prices: (keys: string[]) => ['prices', ...keys] as const,
}
