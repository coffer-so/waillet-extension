import type { ChainId } from '@/shared/types/chain'
import type { SignRequest } from '@/shared/types/review'

export const requestChain = (request: SignRequest): ChainId =>
  request.kind.startsWith('solana.') ? 'solana' : 'avalanche'
