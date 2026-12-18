import { SendTransactionError } from '@solana/web3.js'
import type { Connection } from '@solana/web3.js'

import { SEND_TIMEOUT_MS } from './constants'

export const submitSolanaTransaction = async (
  connection: Connection,
  raw: Uint8Array,
  signature: string,
  timeoutMs: number = SEND_TIMEOUT_MS
): Promise<string> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const sending = connection.sendRawTransaction(raw, {
    skipPreflight: false,
    maxRetries: 3,
  })
  sending.catch(() => undefined)
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, timeoutMs)
  })
  try {
    await Promise.race([sending, timeout])
    return signature
  } catch (error) {
    if (error instanceof SendTransactionError) {
      throw error
    }
    return signature
  } finally {
    clearTimeout(timer)
  }
}
