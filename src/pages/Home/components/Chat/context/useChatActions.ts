import { use } from 'react'

import { ChatActionsContext } from './ChatActionsContext'

export const useChatActions = () => {
  const value = use(ChatActionsContext)
  if (!value) throw new Error('useChatActions must be used inside Chat')
  return value
}
