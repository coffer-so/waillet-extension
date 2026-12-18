import type { SolanaSendPlan, WalletUiReply } from '@/shared/lib/walletUi'

export type ChatFamily = 'coffer' | 'jupiter' | 'kamino' | 'avalanche'
export type TransferPlan = SolanaSendPlan
export type ChatReply = WalletUiReply
export type LoginReply = {
  token: string
  session: string
  history: [string, string][]
}
export type WalletReply = {
  network: 'mainnet'
  address: string
  assets: {
    symbol: string
    mint: string | null
    amount: string
    decimals: number
    program: 'native' | 'spl' | 'token2022'
  }[]
}
export type ChallengeReply = { nonce: string }
export type ResetReply = { session: string }
