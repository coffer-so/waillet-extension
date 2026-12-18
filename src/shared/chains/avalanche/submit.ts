import { BaseError, HttpRequestError, keccak256, TimeoutError } from 'viem'
import type { Hex } from 'viem'

import { getAvalancheClient } from './client'

const isAlreadyKnown = (error: unknown) =>
  error instanceof Error &&
  /already known|known transaction/i.test(error.message)

const isUndelivered = (error: unknown) =>
  error instanceof BaseError &&
  Boolean(
    error.walk(
      (cause) =>
        cause instanceof TimeoutError ||
        cause instanceof HttpRequestError ||
        isAlreadyKnown(cause)
    )
  )

export const submitEvmTransaction = async (serialized: Hex): Promise<Hex> => {
  const hash = keccak256(serialized)
  try {
    await getAvalancheClient().sendRawTransaction({
      serializedTransaction: serialized,
    })
  } catch (error) {
    if (!isUndelivered(error)) throw error
  }
  return hash
}
