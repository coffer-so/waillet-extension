import type { WalletAddresses } from '@/shared/types/chain'

export type SessionStatus = 'loading' | 'noWallet' | 'locked' | 'unlocked'

export type SessionContextValue = {
  status: SessionStatus
  addresses: WalletAddresses | null
  unlock(password: string): Promise<void>
  lock(): Promise<void>
  createWallet(mnemonic: string, password: string): Promise<void>
  resetWallet(): Promise<void>
}

export const useSession = (): SessionContextValue => {
  throw new Error('not implemented')
}
