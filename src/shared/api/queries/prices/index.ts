import { z } from 'zod'

import { AvalancheAddresses, SolanaMints } from '@/shared/constants/tokens'
import type { TokenRef } from '@/shared/types/chain'

import { COINGECKO_AVAX_ID, PriceRoutes } from './constants'
import type { PriceMap, TokenPrice } from './types'

export type * from './types'

type PriceSource = { kind: 'jupiter'; mint: string } | { kind: 'coingecko' }

const jupiterSchema = z.record(
  z.string(),
  z
    .object({
      usdPrice: z.number(),
      priceChange24h: z.number().nullish(),
    })
    .nullable()
)

const coingeckoSchema = z.record(
  z.string(),
  z.object({
    usd: z.number(),
    usd_24h_change: z.number().nullish(),
  })
)

const sameAddress = (left: string, right: string) =>
  left.toLowerCase() === right.toLowerCase()

export const priceKey = (token: Pick<TokenRef, 'chain' | 'id'>) =>
  `${token.chain}:${token.chain === 'avalanche' ? token.id.toLowerCase() : token.id}`

export const priceSourceFor = (
  token: Pick<TokenRef, 'chain' | 'id'>
): PriceSource | null => {
  if (token.chain === 'solana') {
    return {
      kind: 'jupiter',
      mint: token.id === 'native' ? SolanaMints.wSOL : token.id,
    }
  }
  if (token.id === 'native' || sameAddress(token.id, AvalancheAddresses.WAVAX))
    return { kind: 'coingecko' }
  if (sameAddress(token.id, AvalancheAddresses.USDC))
    return { kind: 'jupiter', mint: SolanaMints.USDC }
  return null
}

const fetchJson = async (url: string) => {
  const response = await fetch(url, { headers: { accept: 'application/json' } })
  if (!response.ok) throw new Error(`Price request failed: ${response.status}`)
  return response.json() as Promise<unknown>
}

export const getJupiterPrices = async (
  mints: string[]
): Promise<Record<string, TokenPrice>> => {
  const query = new URLSearchParams({ ids: mints.join(',') })
  const data = jupiterSchema.parse(
    await fetchJson(`${PriceRoutes.jupiter}?${query}`)
  )
  return Object.fromEntries(
    Object.entries(data).flatMap(([mint, entry]) =>
      entry
        ? [
            [
              mint,
              { usd: entry.usdPrice, change24h: entry.priceChange24h ?? null },
            ],
          ]
        : []
    )
  )
}

export const getAvaxPrice = async (): Promise<TokenPrice | null> => {
  const query = new URLSearchParams({
    ids: COINGECKO_AVAX_ID,
    vs_currencies: 'usd',
    include_24hr_change: 'true',
  })
  const data = coingeckoSchema.parse(
    await fetchJson(`${PriceRoutes.coingecko}?${query}`)
  )
  const entry = data[COINGECKO_AVAX_ID]
  return entry
    ? { usd: entry.usd, change24h: entry.usd_24h_change ?? null }
    : null
}

export const getPrices = async (
  tokens: Pick<TokenRef, 'chain' | 'id'>[]
): Promise<PriceMap> => {
  const sources = tokens.flatMap((token) => {
    const source = priceSourceFor(token)
    return source ? [{ key: priceKey(token), source }] : []
  })
  const mints = [
    ...new Set(
      sources.flatMap(({ source }) =>
        source.kind === 'jupiter' ? [source.mint] : []
      )
    ),
  ]
  const needsAvax = sources.some(({ source }) => source.kind === 'coingecko')
  const [jupiter, avax] = await Promise.all([
    mints.length > 0
      ? getJupiterPrices(mints).catch(() => ({}))
      : Promise.resolve({}),
    needsAvax ? getAvaxPrice().catch(() => null) : Promise.resolve(null),
  ])
  if (
    Object.keys(jupiter).length === 0 &&
    avax === null &&
    sources.length > 0
  ) {
    throw new Error('Prices unavailable')
  }
  const jupiterPrices: Record<string, TokenPrice> = jupiter
  return Object.fromEntries(
    sources.flatMap(({ key, source }) => {
      const price =
        source.kind === 'jupiter' ? jupiterPrices[source.mint] : avax
      return price ? [[key, price]] : []
    })
  )
}
