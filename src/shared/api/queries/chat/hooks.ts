import { useMutation } from '@tanstack/react-query'

import { useAgent } from '@/providers/AgentProvider'

import { QueryKeys } from '../../queryKeys'

import type { SendChatParams } from './types'

import { ChatConflictError, createChatMessage, createReset } from './index'

export const useChatMutation = () => {
  const { ensureSession, setSession } = useAgent()
  const mutation = useMutation({
    mutationFn: async (params: SendChatParams) => {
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
    },
  })
  return {
    data: mutation.data ?? null,
    loading: mutation.isPending,
    error: mutation.error,
    send: mutation.mutateAsync,
  }
}

export const useResetChatMutation = () => {
  const { ensureLogin, setSession } = useAgent()
  const mutation = useMutation({
    mutationKey: QueryKeys.chatSession(),
    mutationFn: async () => {
      await ensureLogin()
      const reply = await createReset()
      setSession(reply.session)
      return reply
    },
  })
  return {
    data: mutation.data ?? null,
    loading: mutation.isPending,
    error: mutation.error,
    reset: mutation.mutateAsync,
  }
}
