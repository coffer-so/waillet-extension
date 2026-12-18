import type { ChatReply } from '@/shared/types/agent'

import type { SendChatParams } from './types'

import { ChatConflictError, createChatMessage, createReset } from './index'

export type ChatSessionDeps = {
  ensureSession: () => Promise<string>
  setSession: (session: string) => void
}

export const sendChatMessage = async (
  deps: ChatSessionDeps,
  params: SendChatParams
): Promise<ChatReply> => {
  const { ensureSession, setSession } = deps
  const { message, chain, evmAddress } = params
  const session = await ensureSession()
  try {
    const reply = await createChatMessage({
      session,
      message,
      chain,
      evm_address: evmAddress,
    })
    if (reply.session !== session) setSession(reply.session)
    return reply
  } catch (error) {
    if (!(error instanceof ChatConflictError)) throw error
    const { session: next } = await createReset()
    setSession(next)
    throw new ChatConflictError()
  }
}
