import { use } from 'react'

import type { WalletAddresses } from '@/shared/types/chain'

import { SessionContext } from './SessionContext'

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
  const value = use(SessionContext)
  if (!value) throw new Error('useSession must be used inside SessionProvider')
  return value
}
