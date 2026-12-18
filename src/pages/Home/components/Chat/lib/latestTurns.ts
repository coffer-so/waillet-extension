import type { AgentMessage } from '../components/MessagePart'

// Match the wallet's active conversation window on login and while chatting.
const VISIBLE_TURNS = 24

export const latestTurns = (messages: AgentMessage[]) => {
  const starts = messages.flatMap((message, index) =>
    message.role === 'user' ? [index] : []
  )
  if (starts.length <= VISIBLE_TURNS) return messages
  return messages.slice(starts[starts.length - VISIBLE_TURNS])
}
