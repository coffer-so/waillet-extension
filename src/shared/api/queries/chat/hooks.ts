import { useMutation } from '@tanstack/react-query'

import { useAgent } from '@/providers/AgentProvider'

import { QueryKeys } from '../../queryKeys'

import { sendChatMessage } from './sendChatMessage'
import type { SendChatParams } from './types'

import { createReset, validateChatMessage } from './index'

export const useChatMutation = () => {
  const { ensureSession, reloadLogin } = useAgent()
  const mutation = useMutation({
    mutationFn: (params: SendChatParams) =>
      sendChatMessage({ ensureSession, reloadLogin }, params),
  })
  // Keep rejected text out of React Query's mutation variables as well.
  const send: typeof mutation.mutateAsync = async (params, options) => {
    const message = validateChatMessage(params.message)
    return mutation.mutateAsync({ ...params, message }, options)
  }
  return {
    data: mutation.data ?? null,
    loading: mutation.isPending,
    error: mutation.error,
    send,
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
