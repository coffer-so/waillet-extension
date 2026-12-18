import type { ChainId } from './chain'

export type ConnectResult = { accounts: string[] }
export type DappAccount = { chain: ChainId; address: string }
