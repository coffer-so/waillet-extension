import { use } from 'react'

import type { ChainId } from '@/shared/types/chain'

import { NetworkContext } from './NetworkContext'

export type ChainChangeListener = (chain: ChainId) => void

export type NetworkContextValue = {
  activeChain: ChainId
  setActiveChain(chain: ChainId): Promise<void>
  onChainChange(listener: ChainChangeListener): () => void
}

export const useNetwork = (): NetworkContextValue => {
  const value = use(NetworkContext)
  if (!value) throw new Error('useNetwork must be used inside NetworkProvider')
  return value
}
