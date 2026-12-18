import { z } from 'zod'

import { AvalancheAddresses, SolanaMints } from '@/shared/constants/tokens'
import type { TokenRef } from '@/shared/types/chain'

import {
  TOKEN_SEARCH_BATCH_SIZE,
  TokenRoutes,
  WORMHOLE_AVAX_MINT,
} from './constants'
import type { TokenIconMap } from './types'

export type * from './types'

type IconToken = Pick<TokenRef, 'chain' | 'id'>

type PendingIcon = {
  resolve: (icon: string | null) => void
  reject: (error: unknown) => void
}

const searchSchema = z.array(
  z.object({
    id: z.string(),
    icon: z.string().nullish(),
  })
)

const sameAddress = (left: string, right: string) =>
  left.toLowerCase() === right.toLowerCase()

export const iconMintFor = (token: IconToken): string | null => {
  if (token.chain === 'solana') {
    return token.id === 'native' ? SolanaMints.wSOL : token.id
  }
  if (token.id === 'native' || sameAddress(token.id, AvalancheAddresses.WAVAX))
    return WORMHOLE_AVAX_MINT
  if (sameAddress(token.id, AvalancheAddresses.USDC)) return SolanaMints.USDC
  return null
}

export const getTokenIcons = async (mints: string[]): Promise<TokenIconMap> => {
  const query = new URLSearchParams({ query: mints.join(',') })
  const response = await fetch(`${TokenRoutes.jupiterSearch}?${query}`, {
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new Error(`Token search failed: ${response.status}`)
  const found = new Map(
    searchSchema
      .parse(await response.json())
      .map((entry) => [entry.id, entry.icon ?? null])
  )
  return Object.fromEntries(
    mints.map((mint) => [mint, found.get(mint) ?? null])
  )
}

const pending = new Map<string, PendingIcon[]>()
let flushScheduled = false

const settle = async (mints: string[]) => {
  try {
    const icons = await getTokenIcons(mints)
    mints.forEach((mint) => {
      pending.get(mint)?.forEach(({ resolve }) => resolve(icons[mint] ?? null))
      pending.delete(mint)
    })
  } catch (error) {
    mints.forEach((mint) => {
      pending.get(mint)?.forEach(({ reject }) => reject(error))
      pending.delete(mint)
    })
  }
}

const flush = () => {
  flushScheduled = false
  const mints = [...pending.keys()]
  for (let start = 0; start < mints.length; start += TOKEN_SEARCH_BATCH_SIZE) {
    void settle(mints.slice(start, start + TOKEN_SEARCH_BATCH_SIZE))
  }
}

export const loadTokenIcon = (mint: string) =>
  new Promise<string | null>((resolve, reject) => {
    pending.set(mint, [...(pending.get(mint) ?? []), { resolve, reject }])
    if (flushScheduled) return
    flushScheduled = true
    setTimeout(flush, 0)
  })
