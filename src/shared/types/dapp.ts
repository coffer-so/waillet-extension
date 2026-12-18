import type { ChainId } from './chain'
import type { SolanaSignInInput } from './review'

export type ConnectResult = { accounts: string[] }

export type SolanaDappParams = {
  connect: { silent?: boolean }
  disconnect: Record<string, never>
  signIn: { input: SolanaSignInInput }
  signMessage: { message: string }
  signTransaction: { transaction: string }
  signAllTransactions: { transactions: string[] }
  signAndSendTransaction: { transaction: string }
}

export type SolanaDappResults = {
  connect: ConnectResult
  disconnect: null
  signIn: { address: string; signedMessage: string; signature: string }
  signMessage: { signature: string }
  signTransaction: { signedTransaction: string }
  signAllTransactions: { signedTransactions: string[] }
  signAndSendTransaction: { signature: string }
}

export type DappEventName = 'accountsChanged' | 'chainChanged' | 'disconnect'
export type DappEvent = { event: DappEventName; chain: ChainId; data: unknown }
