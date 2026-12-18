import { use } from 'react'

import type { WalletProfile } from '@/shared/lib/vault/profiles'
import type { WalletAddresses } from '@/shared/types/chain'

import { SessionContext, WalletProfilesContext } from './SessionContext'

export type SessionStatus = 'loading' | 'noWallet' | 'locked' | 'unlocked'

export type SessionContextValue = {
  status: SessionStatus
  addresses: WalletAddresses | null
  unlock(password: string): Promise<void>
  lock(): Promise<void>
  createWallet(mnemonic: string, password: string): Promise<void>
  resetWallet(): Promise<void>
}

export type WalletProfilesValue = {
  /** Every wallet on this device; the active one first. */
  profiles: WalletProfile[]
  switchWallet(id: string): Promise<void>
  /** Parks the active wallet and opens onboarding for another one. */
  addWallet(): Promise<void>
  cancelAddWallet(): Promise<void>
  removeWallet(id: string): Promise<void>
}

export const useSession = (): SessionContextValue => {
  const value = use(SessionContext)
  if (!value) throw new Error('useSession must be used inside SessionProvider')
  return value
}

export const useWalletProfiles = (): WalletProfilesValue => {
  const value = use(WalletProfilesContext)
  if (!value)
    throw new Error('useWalletProfiles must be used inside SessionProvider')
  return value
}
