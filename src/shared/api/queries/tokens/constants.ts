export const TokenRoutes = {
  jupiterSearch: 'https://lite-api.jup.ag/tokens/v2/search',
} as const

export const WORMHOLE_AVAX_MINT = 'KgV1GvrHQmRBY8sHQQeUKwTm2r2h8t4C8qt12Cw1HVE'

export const TOKEN_ICON_STALE_MS = 24 * 60 * 60 * 1000

export const TOKEN_SEARCH_BATCH_SIZE = 20

export const TokenQueryKeys = {
  icon: (mint: string) => ['tokens', 'icon', mint] as const,
}
