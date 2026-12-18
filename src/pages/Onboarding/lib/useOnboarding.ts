import { use } from 'react'

import { OnboardingContext } from './OnboardingContext'

export const useOnboarding = () => {
  const value = use(OnboardingContext)
  if (!value) throw new Error('useOnboarding must be used inside Onboarding')
  return value
}
