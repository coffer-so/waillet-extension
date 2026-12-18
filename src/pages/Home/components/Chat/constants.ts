export const ChatCopyDictionary = {
  placeholder: 'Ask the agent',
  send: 'Send',
  empty: 'Ask about your balances or tell the agent what to do.',
  typing: 'Agent is typing',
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

export type ChatDraft = {
  id: number
  text: string
}

export type ProposalStatus =
  'pending' | 'signed' | 'rejected' | 'failed' | 'cancelled'

export type ProposalKind = 'transfer' | 'swap' | 'supply' | 'withdraw'

export type ProposalSummary = {
  kind: ProposalKind
  amount: string
  token: string
  recipient: string | null
  receive: string | null
}

export type ProposalData = ProposalSummary & {
  status: ProposalStatus
}

export type NoticeData = {
  text: string
  href: string | null
}
