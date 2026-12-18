import type { ChainId, TokenRef } from '@/shared/types/chain'

import { Env } from './env'

type ChainMeta = {
  label: string
  rpcUrl: string
  explorerTxUrl: string
  nativeToken: TokenRef
  genesisHash?: string
  chainId?: number
}

export const SOLANA_GENESIS_HASH =
  '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'
export const SOLANA_CHAIN = 'solana:mainnet'
export const AVALANCHE_CHAIN_ID = 43114
export const AVALANCHE_CHAIN_ID_HEX = '0xa86a'

export const ChainDictionary = {
  solana: {
    label: 'Solana',
    rpcUrl: Env.solanaRpcUrl,
    explorerTxUrl: 'https://solscan.io/tx/',
    nativeToken: {
      chain: 'solana',
      id: 'native',
      symbol: 'SOL',
      decimals: 9,
    },
    genesisHash: SOLANA_GENESIS_HASH,
  },
  avalanche: {
    label: 'Avalanche',
    rpcUrl: Env.avalancheRpcUrl,
    explorerTxUrl: 'https://snowtrace.io/tx/',
    nativeToken: {
      chain: 'avalanche',
      id: 'native',
      symbol: 'AVAX',
      decimals: 18,
    },
    chainId: AVALANCHE_CHAIN_ID,
  },
} as const satisfies Record<ChainId, ChainMeta>
