import type { ChainId } from '@/shared/types/chain'

import {
  STORAGE_VERSION,
  WALLET_UI_VERSION,
  walletUiReplySchema,
} from './schema'
import type { WalletUiReply } from './schema'

export class WalletUiMismatchError extends Error {
  override name = 'WalletUiMismatchError'
  constructor(reason: string) {
    super(`Discarded wallet response: ${reason}`)
  }
}

export type WalletUiExpectation = {
  session: string
  chain: ChainId
  account: string
  kind: 'open' | 'message'
}

export const isSameAccount = (chain: ChainId, left: string, right: string) =>
  chain === 'avalanche'
    ? left.toLowerCase() === right.toLowerCase()
    : left === right

const mismatch = (reply: WalletUiReply, expected: WalletUiExpectation) => {
  if (reply.session !== expected.session) return 'session'
  if (reply.ui.version !== WALLET_UI_VERSION) return 'version'
  if (reply.ui.chain !== expected.chain) return 'chain'
  if (!isSameAccount(expected.chain, reply.ui.account, expected.account))
    return 'account'
  if (expected.kind === 'open') {
    if (reply.event !== 'wallet_open') return 'event'
    if (reply.storageVersion !== STORAGE_VERSION) return 'storageVersion'
    return null
  }
  return reply.event === undefined ? null : 'event'
}

export const parseWalletUiReply = (
  data: unknown,
  expected: WalletUiExpectation
): WalletUiReply => {
  const result = walletUiReplySchema.safeParse(data)
  if (!result.success) throw new WalletUiMismatchError('schema')
  const reason = mismatch(result.data, expected)
  if (reason) throw new WalletUiMismatchError(reason)
  return result.data
}
