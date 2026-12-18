import type { ChainId, TokenRef } from '@/shared/types/chain'

import {
  AVALANCHE_CHAIN_ID,
  SOLANA_GENESIS_HASH,
} from './chainIds'
import { Env } from './env'

export {
  AVALANCHE_CHAIN_ID,
  AVALANCHE_CHAIN_ID_HEX,
  SOLANA_CHAIN,
  SOLANA_GENESIS_HASH,
} from './chainIds'

type ChainMeta = {
  label: string
  rpcUrl: string
  explorerTxUrl: string
  nativeToken: TokenRef
  genesisHash?: string
  chainId?: number
}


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
