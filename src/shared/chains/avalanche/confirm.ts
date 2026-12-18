import type { Hex } from 'viem'

import type { Confirmation } from '@/shared/types/review'

import { getAvalancheClient } from './client'
import { RECEIPT_TIMEOUT_MS } from './constants'

export const confirmEvmTransaction = async (
  hash: Hex,
  timeout = RECEIPT_TIMEOUT_MS
): Promise<Confirmation> => {
  let replaced = false
  try {
    const receipt = await getAvalancheClient().waitForTransactionReceipt({
      hash,
      timeout,
      onReplaced: ({ reason }) => {
        replaced = reason !== 'repriced'
      },
    })
    if (replaced) return 'failed'
    return receipt.status === 'success' ? 'confirmed' : 'failed'
  } catch {
    return 'unknown'
  }
}
