import type { ChatReply } from '@/shared/types/agent'

import type { SendChatParams } from './types'

import {
  ChatConflictError,
  createChatMessage,
  validateChatMessage,
} from './index'

export type ChatSessionDeps = {
  ensureSession: () => Promise<string>
  reloadLogin: () => Promise<string>
}

export const sendChatMessage = async (
  deps: ChatSessionDeps,
  params: SendChatParams
): Promise<ChatReply> => {
  const { ensureSession, reloadLogin } = deps
  const { chain, account, evmAddress, signal } = params
  signal?.throwIfAborted()
  const message = validateChatMessage(params.message)
  const session = await ensureSession()
  signal?.throwIfAborted()
  try {
    return await createChatMessage({
      signal,
      session,
      message,
      chain,
      account,
      evm_address: evmAddress,
    })
  } catch (error) {
    if (!(error instanceof ChatConflictError)) throw error
    signal?.throwIfAborted()
    // A competing response may already have committed. Resync the current
    // conversation without deleting it or replaying a transfer command.
    await reloadLogin()
    signal?.throwIfAborted()
    throw error
  }
}
