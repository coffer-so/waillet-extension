import { use } from 'react'

import { AgentContext } from './AgentContext'

export const useAgent = () => {
  const value = use(AgentContext)
  if (!value) throw new Error('useAgent must be used inside AgentProvider')
  return value
}
