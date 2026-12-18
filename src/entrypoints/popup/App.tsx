import { ModalProvider } from '@/providers/ModalProvider'
import { QueryProvider } from '@/providers/QueryProvider'
import { SessionProvider } from '@/providers/SessionProvider'
import { Toaster } from '@/shared/ui/Toast'

import { PopupRouter } from './router'

export const App = () => (
  <QueryProvider>
    <SessionProvider>
      <ModalProvider>
        <PopupRouter />
        <Toaster />
      </ModalProvider>
    </SessionProvider>
  </QueryProvider>
)
