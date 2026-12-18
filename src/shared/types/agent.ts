export type ChatFamily = 'coffer' | 'jupiter' | 'kamino' | 'avalanche'
export type TransferPlan = {
  id: string
  network: 'mainnet'
  sender: string
  recipient: string
  amount: string
  decimals: number
  mint: string | null
  source: string | null
  destination: string | null
  fee: string
  message: string
  lastValidBlockHeight: number
}
export type ChatReply = {
  session: string
  answer: string
  plan: TransferPlan | null
  action: ChatFamily | null
}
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
