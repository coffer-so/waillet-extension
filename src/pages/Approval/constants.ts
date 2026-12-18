import type { DappMethod } from '@/shared/lib/messaging/protocol'

export const ApprovalCopyDictionary = {
  connectTitle: 'Connect to this site',
  connectText:
    'The site will see your address and can ask you to sign. It cannot move funds without your approval.',
  site: 'Site',
  network: 'Network',
  account: 'Account',
  approve: 'Approve',
  reject: 'Reject',
  expired: 'Request expired',
  expiredText: 'This request is no longer open. You can close this window.',
  noWallet: 'No wallet yet',
  noWalletText: 'Create or import a wallet in the CWallet side panel first.',
  answered: 'Done',
  answeredText: 'You can close this window.',
  declined: 'Request declined',
  declinedText: 'CWallet cannot accept this request from the site.',
  loading: 'Loading request',
} as const satisfies Record<string, string>

export const INVALID_PARAMS = {
  code: -32602,
  message: 'Invalid params',
} as const

export type ApprovalOutcome =
  { result: unknown } | { error: { code: number; message: string } }

export const CONNECT_METHODS: readonly DappMethod[] = [
  'connect',
  'eth_requestAccounts',
]
