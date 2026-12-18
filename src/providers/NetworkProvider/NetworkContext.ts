import { createContext } from 'react'

import type { NetworkContextValue } from './useNetwork'

export const NetworkContext = createContext<NetworkContextValue | null>(null)
