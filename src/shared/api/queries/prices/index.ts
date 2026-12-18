import { z } from 'zod'

import { Env } from '@/shared/config/env'
import { AvalancheAddresses, SolanaMints } from '@/shared/constants/tokens'
import type { TokenRef } from '@/shared/types/chain'

import type { PriceMap } from './types'

export type * from './types'

type Asset = Pick<TokenRef, 'chain' | 'id'>
const quote = z
  .strictObject({
    usd: z.number().positive().max(1e9),
    change24h: z.number().min(-100).max(1e8).nullable(),
  })
  .optional()
const market = z.strictObject({ SOL: quote, USDC: quote, AVAX: quote })

export const priceKey = (token: Asset) =>
  `${token.chain}:${token.chain === 'avalanche' ? token.id.toLowerCase() : token.id}`

export const priceSourceFor = (
  token: Asset
): 'SOL' | 'AVAX' | 'USDC' | null => {
  if (token.chain === 'solana') {
    if (token.id === 'native' || token.id === SolanaMints.wSOL) return 'SOL'
    if (token.id === SolanaMints.USDC) return 'USDC'
    return null
  }
  if (
    token.id === 'native' ||
    token.id.toLowerCase() === AvalancheAddresses.WAVAX.toLowerCase()
  )
    return 'AVAX'
  if (token.id.toLowerCase() === AvalancheAddresses.USDC.toLowerCase())
    return 'USDC'
  return null
}

export const getPrices = async (tokens: Asset[]): Promise<PriceMap> => {
  if (!tokens.some(priceSourceFor)) return {}
  const response = await fetch(Env.agentApiUrl + '/v1/prices', {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(8500),
  })
  if (!response.ok) throw new Error('Prices unavailable')
  const prices = market.parse(await response.json())
  const rows: PriceMap = {}
  for (const token of tokens) {
    const key = priceSourceFor(token)
    if (key && prices[key]) rows[priceKey(token)] = prices[key]
  }
  if (!Object.keys(rows).length) throw new Error('Prices unavailable')
  return rows
}
