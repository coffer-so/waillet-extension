import type { SolanaSignInInput as WalletStandardSignInInput } from '@solana/wallet-standard-features'

import type {
  ChainId,
  DerivedKeys,
  BalancesResult,
  EvmAddress,
  TokenBalance,
  TokenRef,
} from './chain'

export type SolanaSignInInput = WalletStandardSignInInput
export type RequestSource =
  | { type: 'agent'; chatSession: string }
  | { type: 'dapp'; origin: string; requestId: string }
export type SignRequest =
  | {
      kind: 'solana.transaction'
      source: RequestSource
      transaction: string
      submit: boolean
    }
  | { kind: 'solana.message'; source: RequestSource; message: string }
  | { kind: 'solana.signIn'; source: RequestSource; input: SolanaSignInInput }
  | {
      kind: 'evm.transaction'
      source: RequestSource
      transaction: EvmTransactionRequest
    }
  | { kind: 'evm.typedData'; source: RequestSource; typedData: string }
  | { kind: 'evm.personalSign'; source: RequestSource; message: EvmAddress }
export type EvmTransactionRequest = {
  to: EvmAddress
  data?: EvmAddress
  value?: string
  gas?: string
  nonce?: number
}
export type Effect =
  | { type: 'balance'; token: TokenRef; delta: bigint; all?: boolean }
  | {
      type: 'approval'
      token: TokenRef
      spender: string
      amount: bigint | 'unlimited'
    }
export type WarningCode =
  | 'unlimitedApproval'
  | 'permitSignature'
  | 'unknownProgram'
  | 'unknownContract'
  | 'wouldFail'
  | 'insufficientGas'
  | 'staleReview'
  | 'transferHook'
export type ReviewStatus = 'ok' | 'wouldFail' | 'undetermined'
export type Review = {
  request: SignRequest
  status: ReviewStatus
  effects: Effect[]
  warnings: WarningCode[]
  fee: TokenBalance | null
  counterparty: string | null
  undeterminedReason: string | null
  reviewedAt: number
}
export type ExecuteResult =
  | { kind: 'solana.submitted'; signature: string }
  | { kind: 'solana.signed'; signedTransaction: string }
  | { kind: 'evm.submitted'; hash: EvmAddress }
  | { kind: 'signature'; signature: string }
export type Confirmation = 'confirmed' | 'failed' | 'unknown'
export type ActionIntent =
  | {
      family: 'kamino'
      op: 'supply' | 'borrow' | 'repay' | 'withdraw'
      amount: string
      asset: 'SOL' | 'USDC'
    }
  | {
      family: 'jupiter'
      op: 'swap'
      tokenIn: string
      tokenOut: string
      amount: string
      slippageBps: number
    }
  | {
      family: 'coffer'
      op: 'add' | 'remove'
      amount: string
      asset: string
      pool: string
    }
  | { family: 'coffer'; op: 'create'; sol: string; usdc: string }
  | { family: 'avalanche'; op: 'lp'; wavax: string; usdc: string }
  | {
      family: 'coffer'
      op: 'swap'
      amount: string
      tokenIn: string
      tokenOut: string
      slippageBps: number
    }
  | {
      family: 'avalanche'
      op: 'aaveSupply' | 'aaveWithdraw'
      amount: string
      token: 'USDC'
    }
  | {
      family: 'avalanche'
      op: 'transfer'
      amount: string
      token: 'AVAX' | 'USDC'
      to: EvmAddress
    }
export type ChainAdapter = {
  chain: ChainId
  getBalances(address: string): Promise<BalancesResult>
  buildAction(intent: ActionIntent, owner: string): Promise<SignRequest[]>
  review(request: SignRequest, owner: string): Promise<Review>
  execute(request: SignRequest, keys: DerivedKeys): Promise<ExecuteResult>
  confirm(result: ExecuteResult): Promise<Confirmation>
}
export const REVIEW_TTL_MS = 60_000
