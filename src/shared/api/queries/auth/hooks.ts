import { useMutation } from '@tanstack/react-query'

import { useAgent } from '@/providers/AgentProvider'

export const useAgentLogin = () => {
  const { ensureLogin } = useAgent()
  const mutation = useMutation({ mutationFn: ensureLogin })
  return {
    data: mutation.data ?? null,
    loading: mutation.isPending,
    error: mutation.error,
    login: mutation.mutateAsync,
  }
}
