import type { ChainAdapter } from '@/shared/types/review'

const notImplemented = async (): Promise<never> => {
  throw new Error('not implemented')
}

export const avalancheAdapter: ChainAdapter = {
  chain: 'avalanche',
  getBalances: notImplemented,
  buildAction: notImplemented,
  review: notImplemented,
  execute: notImplemented,
  confirm: notImplemented,
}
