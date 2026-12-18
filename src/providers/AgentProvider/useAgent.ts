export type AgentContextValue = {
  ensureLogin(): Promise<string>
  session: string | null
  history: [string, string][]
}

export const useAgent = (): AgentContextValue => {
  throw new Error('not implemented')
}
