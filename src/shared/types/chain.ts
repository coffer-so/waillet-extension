export type ChainId = 'solana' | 'avalanche'
export type EvmAddress = `0x${string}`
export type WalletAddresses = { solana: string; avalanche: EvmAddress }
export type TokenRef = {
  chain: ChainId
  id: string
  symbol: string
  decimals: number
}
export type TokenBalance = TokenRef & { raw: bigint }
export type BalancesResult =
  | { status: 'ok'; balances: TokenBalance[] }
  | { status: 'unavailable'; reason: string }
export type DerivedKeys = {
  solana: { address: string; secretKey: Uint8Array }
  avalanche: { address: EvmAddress; privateKey: Uint8Array }
}
