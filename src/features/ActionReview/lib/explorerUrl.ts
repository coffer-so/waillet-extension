import { ChainDictionary } from '@/shared/config/chains'
import type { ChainId } from '@/shared/types/chain'
import type { ExecuteResult } from '@/shared/types/review'

const transactionId = (result: ExecuteResult) => {
  if (result.kind === 'solana.submitted') return result.signature
  if (result.kind === 'evm.submitted') return result.hash
  return null
}

export const explorerUrl = (chain: ChainId, result: ExecuteResult) => {
  const id = transactionId(result)
  return id === null ? null : `${ChainDictionary[chain].explorerTxUrl}${id}`
}
