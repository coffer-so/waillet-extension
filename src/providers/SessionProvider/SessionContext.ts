import { createContext } from 'react'

import type { SessionContextValue, WalletProfilesValue } from './useSession'

export const SessionContext = createContext<SessionContextValue | null>(null)

export const WalletProfilesContext = createContext<WalletProfilesValue | null>(
  null
)
