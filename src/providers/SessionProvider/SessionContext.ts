import { createContext } from 'react'

import type { SessionContextValue } from './useSession'

export const SessionContext = createContext<SessionContextValue | null>(null)
