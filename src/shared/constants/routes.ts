export const AppRoutes = {
  onboarding: '/onboarding',
  onboardingCreate: '/onboarding/create',
  onboardingBackup: '/onboarding/backup',
  onboardingImport: '/onboarding/import',
  onboardingPassword: '/onboarding/password',
  unlock: '/unlock',
  home: '/',
  settings: '/settings',
  approve: '/approve/:requestId',
} as const

export const approvePath = (requestId: string) =>
  AppRoutes.approve.replace(':requestId', encodeURIComponent(requestId))
