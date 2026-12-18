import { createContext } from 'react'

export type AgentContextValue = {
  ensureLogin(): Promise<string>
  ensureSession(): Promise<string>
  reloadLogin(): Promise<string>
  session: string | null
  history: [string, string][]
  setSession(session: string): void
  logout(): void
}

export const AgentContext = createContext<AgentContextValue | null>(null)
