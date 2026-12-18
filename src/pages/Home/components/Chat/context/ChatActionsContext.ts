import { createContext } from 'react'

export type ChatActions = {
  prefill(text: string): void
  reviewTransaction(cardId: string): void
  openBuilder(cardId: string, amount?: string): void
}

export const ChatActionsContext = createContext<ChatActions | null>(null)
