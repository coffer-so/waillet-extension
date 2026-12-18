import './solana/bufferGlobal'

import type { ChainId } from '@/shared/types/chain'
import type { ChainAdapter } from '@/shared/types/review'

import { avalancheAdapter } from './avalanche/adapter'
import { solanaAdapter } from './solana/adapter'

const adapters = {
  solana: solanaAdapter,
  avalanche: avalancheAdapter,
} as const satisfies Record<ChainId, ChainAdapter>

export const getChainAdapter = (chain: ChainId): ChainAdapter => adapters[chain]
