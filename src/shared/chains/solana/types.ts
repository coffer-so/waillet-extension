import type { Review } from '@/shared/types/review'

export type ReviewStamp = {
  transaction?: string
  submit?: boolean
  reviewedAt: number
  blockhash: string | null
  lastValidBlockHeight: number | null
}

export type AccountSnapshot = {
  owner: string
  lamports: bigint
  data: Uint8Array
}

export type AccountChange = {
  address: string
  pre: AccountSnapshot | null
  post: AccountSnapshot | null
}

export type SimulationResult =
  | { status: 'ok'; keys: string[]; changes: AccountChange[] }
  | { status: 'wouldFail'; error: string }
  | { status: 'undetermined'; reason: string }

export type TokenAccountState = {
  mint: string
  owner: string
  amount: bigint
  delegate: string | null
  delegatedAmount: bigint
  closeAuthority: string | null
}

export type SolanaTransactionReview = Pick<
  Review,
  | 'status'
  | 'effects'
  | 'warnings'
  | 'fee'
  | 'undeterminedReason'
  | 'counterparty'
> & { blockhash: string }
