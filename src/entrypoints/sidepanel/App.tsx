import { RouterProvider } from 'react-router'

import { Toaster } from '@/shared/ui/Toast'

import { AppProviders } from './components/AppProviders'
import { createSidepanelRouter } from './router'

const router = createSidepanelRouter()

export const App = () => (
  <AppProviders>
    <RouterProvider router={router} />
    <Toaster />
  </AppProviders>
)
