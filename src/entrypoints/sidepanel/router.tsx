import { createHashRouter, Navigate } from 'react-router'
import type { RouteObject } from 'react-router'

import { Home } from '@/pages/Home'
import {
  BackupCheck,
  CreateWallet,
  ImportWallet,
  Onboarding,
  SetPassword,
  Welcome,
} from '@/pages/Onboarding'
import { Settings } from '@/pages/Settings'
import { Unlock } from '@/pages/Unlock'
import { AppRoutes } from '@/shared/constants/routes'

import { SessionGuard } from './components/SessionGuard'

const KIT_PATH = '/kit'

const devRoutes: RouteObject[] = import.meta.env.DEV
  ? [
      {
        path: KIT_PATH,
        lazy: async () => {
          const { Kit } = await import('@/pages/Kit')
          return { Component: Kit }
        },
      },
    ]
  : []

export const routes: RouteObject[] = [
  ...devRoutes,
  {
    element: <SessionGuard allow="noWallet" />,
    children: [
      {
        path: AppRoutes.onboarding,
        element: <Onboarding />,
        children: [
          { index: true, element: <Welcome /> },
          { path: AppRoutes.onboardingCreate, element: <CreateWallet /> },
          { path: AppRoutes.onboardingBackup, element: <BackupCheck /> },
          { path: AppRoutes.onboardingImport, element: <ImportWallet /> },
          { path: AppRoutes.onboardingPassword, element: <SetPassword /> },
        ],
      },
    ],
  },
  {
    element: <SessionGuard allow="locked" />,
    children: [{ path: AppRoutes.unlock, element: <Unlock /> }],
  },
  {
    element: <SessionGuard allow="unlocked" />,
    children: [
      { path: AppRoutes.home, element: <Home /> },
      { path: AppRoutes.settings, element: <Settings /> },
    ],
  },
  { path: '*', element: <Navigate replace to={AppRoutes.home} /> },
]

export const createSidepanelRouter = () => createHashRouter(routes)
