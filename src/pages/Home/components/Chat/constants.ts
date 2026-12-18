export const ChatCopyDictionary = {
  title: 'Agent',
  placeholder: 'Ask the agent',
  send: 'Send',
  newChat: 'New chat',
  empty: 'Ask about your balances or tell the agent what to do.',
  unsupported: 'This action is not supported in this version.',
  planInvalid: 'The transfer from the agent could not be verified.',
  buildFailed: 'Could not prepare this action.',
  unavailable: 'The agent is unavailable. Try again.',
  rejected: 'Request rejected.',
  confirmed: 'Transaction confirmed.',
  failed: 'Transaction failed.',
  unknown: 'Transaction sent. Its status is unknown.',
  explorer: 'View in explorer',
} as const satisfies Record<string, string>

export type ChatEntryRole = 'user' | 'agent' | 'notice'

export type ChatEntry = {
  id: string
  role: ChatEntryRole
  text: string
  href?: string
}

export type ChatDraft = {
  id: number
  text: string
}
