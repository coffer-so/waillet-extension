import type { ChatReply } from '@/shared/types/agent'

import type { SendChatParams } from './types'

import {
  ChatConflictError,
  createChatMessage,
  createReset,
  validateChatMessage,
} from './index'

export type ChatSessionDeps = {
  ensureSession: () => Promise<string>
  setSession: (session: string) => void
}

export const sendChatMessage = async (
  deps: ChatSessionDeps,
  params: SendChatParams
): Promise<ChatReply> => {
  const { ensureSession, setSession } = deps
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
    const { session: next } = await createReset(signal)
    signal?.throwIfAborted()
    setSession(next)
    throw new ChatConflictError()
  }
}
