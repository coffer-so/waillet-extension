import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { ModalProvider } from '@/providers/ModalProvider'
import { Toaster } from '@/shared/ui/Toast'

import { PopupRouter } from './router'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: false },
    mutations: { retry: false },
  },
})

export const App = () => (
  <QueryClientProvider client={queryClient}>
    <ModalProvider>
      <PopupRouter />
      <Toaster />
    </ModalProvider>
  </QueryClientProvider>
)
