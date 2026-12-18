import type { Connection } from '@solana/web3.js'

import type { Confirmation } from '@/shared/types/review'

import { CONFIRM_INTERVAL_MS, CONFIRM_TIMEOUT_MS } from './constants'

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms)
  })

const readStatus = async (
  connection: Connection,
  signature: string
): Promise<Confirmation | null> => {
  try {
    const { value } = await connection.getSignatureStatuses([signature], {
      searchTransactionHistory: true,
    })
    const status = value[0]
    if (!status) {
      return null
    }
    if (status.err) {
      return 'failed'
    }
    const level = status.confirmationStatus
    return level === 'confirmed' || level === 'finalized' ? 'confirmed' : null
  } catch {
    return null
  }
}

export const confirmSolanaSignature = async (
  connection: Connection,
  signature: string,
  timeoutMs: number = CONFIRM_TIMEOUT_MS,
  intervalMs: number = CONFIRM_INTERVAL_MS
): Promise<Confirmation> => {
  const deadline = Date.now() + timeoutMs
  let status = await readStatus(connection, signature)
  while (status === null && Date.now() < deadline) {
    await sleep(Math.min(intervalMs, deadline - Date.now()))
    status = await readStatus(connection, signature)
  }
  return status ?? 'unknown'
}
