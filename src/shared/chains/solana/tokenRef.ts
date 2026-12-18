import { TokenDictionary } from '@/shared/constants/tokens'
import type { TokenRef } from '@/shared/types/chain'

const knownTokens: readonly TokenRef[] = Object.values(TokenDictionary.solana)

const shortenMint = (mint: string) => `${mint.slice(0, 4)}…${mint.slice(-4)}`

export const describeMint = (mint: string, decimals: number): TokenRef => ({
  chain: 'solana',
  id: mint,
  symbol:
    knownTokens.find((token) => token.id === mint)?.symbol ?? shortenMint(mint),
  decimals,
})
