import type { ChainId } from '@/shared/types/chain'

export type ChainChangeListener = (chain: ChainId) => void

export type NetworkContextValue = {
  activeChain: ChainId
  setActiveChain(chain: ChainId): Promise<void>
  onChainChange(listener: ChainChangeListener): () => void
}

export const useNetwork = (): NetworkContextValue => {
  throw new Error('not implemented')
}
