export const PRICES_REFETCH_MS = 60_000
export const PriceQueryKeys = {
  prices: (keys: string[]) => ['prices', ...keys] as const,
}
