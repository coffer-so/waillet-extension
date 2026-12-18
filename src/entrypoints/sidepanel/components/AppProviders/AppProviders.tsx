import type { ReactNode } from 'react'

import { AgentProvider } from '@/providers/AgentProvider'
import { ModalProvider } from '@/providers/ModalProvider'
import { NetworkProvider } from '@/providers/NetworkProvider'
import { QueryProvider } from '@/providers/QueryProvider'
import { SessionProvider } from '@/providers/SessionProvider'

type Props = { children: ReactNode }

export const AppProviders = (props: Props) => {
  const { children } = props

  return (
    <QueryProvider>
      <SessionProvider>
        <NetworkProvider>
          <AgentProvider>
            <ModalProvider>{children}</ModalProvider>
          </AgentProvider>
        </NetworkProvider>
      </SessionProvider>
    </QueryProvider>
  )
}
