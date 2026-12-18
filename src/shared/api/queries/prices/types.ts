export type TokenPrice = {
  usd: number
  change24h: number | null
}

export type PriceMap = Record<string, TokenPrice>
