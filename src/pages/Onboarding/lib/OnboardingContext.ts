import { createContext } from 'react'

export type OnboardingContextValue = {
  mnemonic: string | null
  setMnemonic(mnemonic: string | null): void
}

export const OnboardingContext = createContext<OnboardingContextValue | null>(
  null
)
