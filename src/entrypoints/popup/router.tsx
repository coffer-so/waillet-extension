import { createHashRouter, RouterProvider } from 'react-router'

import { Approval } from '@/pages/Approval'
import { AppRoutes } from '@/shared/constants/routes'

const router = createHashRouter([
  { path: AppRoutes.approve, element: <Approval /> },
  { path: '*', element: <Approval /> },
])

export const PopupRouter = () => <RouterProvider router={router} />
