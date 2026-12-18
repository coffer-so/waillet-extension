import { useMutation } from '@tanstack/react-query'

import { useAgent } from '@/providers/AgentProvider'

import { QueryKeys } from '../../queryKeys'

import { sendChatMessage } from './sendChatMessage'
import type { SendChatParams } from './types'

import { createReset } from './index'

export const useChatMutation = () => {
  const { ensureSession, setSession } = useAgent()
  const mutation = useMutation({
    mutationFn: (params: SendChatParams) =>
      sendChatMessage({ ensureSession, setSession }, params),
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
